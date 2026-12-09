import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { baseline, environmentValues, hash, loopbackOrigin, readJson, root, runtime, writeJson } from '../../contract-tests/scripts/common.mjs';
import { captureResponse, compareRuns, meaningfulHeaders, normalize } from '../../contract-tests/scripts/snapshot.mjs';
import { projectResponse } from '../../contract-tests/scripts/volatile.mjs';

const newman = createRequire(path.join(root, 'package.json'))('newman');
const collections = ['bootstrap', 'runtime-probes', 'controlled-smoke'];
const reportFile = process.argv[2];
if (!reportFile) throw new Error('Pass the path for the summary JSON report');

const report = {
  phpCommit: process.env.GITHUB_SHA ?? null,
  baselineCommit: baseline.commit,
  fixtureVersion: baseline.fixtureVersion,
  source: 'recorded-java-http-snapshots',
  liveJavaComparison: false,
  phase: 'fixture-identity',
  pass: false,
  collections: [],
};

function mismatchDetails(id, expected, actual, policy) {
  const java = expected.cases.find(item => item.id === id).response;
  const php = actual.cases.find(item => item.id === id).response;
  const details = { id, javaStatus: java.status, phpStatus: php.status };

  try {
    const rules = policy.cases[id] ?? [];
    const { status: javaStatus, headers: javaHeaders, ...javaPayload } = normalize(java, rules, expected.aliases);
    const { status: phpStatus, headers: phpHeaders, ...phpPayload } = normalize(php, rules, actual.aliases);
    details.headers = meaningfulHeaders.filter(header => javaHeaders[header] !== phpHeaders[header]);
    details.payloadDiffers = !isDeepStrictEqual(javaPayload, phpPayload);
  } catch {
    details.normalizationFailed = true;
    details.headers = meaningfulHeaders.filter(header => java.headers[header] !== php.headers[header]);
  }

  return details;
}

try {
  const environment = readJson(path.join(root, 'env/local.json'));
  const values = environmentValues(environment);
  const origin = loopbackOrigin(values.baseUrl);
  const state = readJson(path.join(runtime, 'local.fixture-state.json'));
  assert.equal(origin, 'http://127.0.0.1:18018');
  assert.equal(values.target, 'local');
  assert.equal(values.baselineCommit, baseline.commit);
  assert.equal(values.fixtureVersion, baseline.fixtureVersion);
  assert.equal(state.version, baseline.fixtureVersion);
  assert.equal(state.target, 'local');
  assert.equal(Number(values.schedule), state.aliases.schedule);

  const identity = await fetch(`${origin}/api/doctor-schedules/${state.aliases.schedule}`, {
    headers: { Authorization: `Bearer ${values.tokenADMIN}` }, redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  assert.equal(identity.status, 200);
  const fixture = await identity.json();
  assert.equal(fixture.note, 'contract18-v2');
  assert.equal(fixture.doctorId, state.aliases.doctor);
  assert.equal(fixture.scheduleDate, state.date);

  const policy = readJson(path.join(root, 'normalization.json'));
  const { jwt } = readJson(path.join(runtime, 'secrets.json'));
  for (const name of collections) {
    const result = { name, phase: 'snapshot-validation', pass: false };
    report.collections.push(result);
    try {
      const snapshotFile = `evidence/java-${name}.json`;
      const snapshot = readJson(path.join(root, snapshotFile));
      const text = readFileSync(path.join(root, 'collections', `${name}.postman_collection.json`), 'utf8');
      const collection = JSON.parse(text);
      const expectedCaseIds = collection.item.map(item => item.id);
      assert.equal(snapshot.metadata.target, 'java');
      assert.equal(snapshot.metadata.source, 'live-http');
      assert.equal(snapshot.metadata.baselineCommit, baseline.commit);
      assert.equal(snapshot.metadata.fixtureVersion, baseline.fixtureVersion);
      assert.equal(snapshot.metadata.manifestHash, state.manifestHash);
      assert.equal(snapshot.metadata.collectionHash, hash(text));
      assert.deepEqual(snapshot.metadata.expectedCaseIds, expectedCaseIds);
      assert.ok(expectedCaseIds.length > 0 && snapshot.metadata.assertions > 0);
      for (const key of ['assertionFailures', 'runtimeFailures', 'transportErrors', 'redactions']) {
        assert.equal(snapshot.metadata[key], 0);
      }
      result.snapshot = snapshotFile;
      result.snapshotCapturedAt = snapshot.metadata.finishedAt;
      result.snapshotJarSha256 = snapshot.metadata.javaJarSha256;

      result.phase = 'newman';
      const cases = [];
      let transportErrors = 0;
      const failedCases = new Set();
      const context = { aliases: state.aliases, jwtSecret: jwt, bindings: new Map() };
      const summary = await new Promise((resolve, reject) => {
        const runner = newman.run({ collection, environment, reporters: [], timeoutRequest: 10000,
          timeoutScript: 5000, timeout: 180000, ignoreRedirects: true, insecure: false, workingDir: root,
        }, (error, run) => error ? reject(error) : resolve(run));
        runner.on('assertion', (error, { item }) => {
          if (error && expectedCaseIds.includes(item?.id)) failedCases.add(item.id);
        });
        runner.on('request', (error, { item, response }) => {
          try {
            if (error) throw error;
            context.nowSeconds = Math.floor(Date.now() / 1000);
            cases.push({ id: item.id, response: projectResponse(captureResponse(response), policy.cases[item.id] ?? [], context) });
          } catch {
            transportErrors++;
          }
        });
      });
      const local = { metadata: {
        target: 'local', source: 'live-http', baselineCommit: baseline.commit, fixtureVersion: state.version,
        manifestHash: state.manifestHash, collectionHash: hash(text), expectedCaseIds, transportErrors,
        assertionFailures: summary.run.stats.assertions.failed, runtimeFailures: summary.run.failures.length,
      }, aliases: state.aliases, cases };
      Object.assign(result, {
        responses: cases.length, expectedResponses: expectedCaseIds.length,
        assertions: summary.run.stats.assertions.total, assertionFailures: local.metadata.assertionFailures,
        runtimeFailures: local.metadata.runtimeFailures, transportErrors, failedCases: [...failedCases],
      });
      result.phase = 'snapshot-comparison';
      const comparison = compareRuns(snapshot, local, policy);
      result.mismatches = comparison.differences.length;
      result.mismatchedCases = comparison.differences.map(({ id }) => id);
      result.mismatchDetails = result.mismatchedCases.map(id => mismatchDetails(id, snapshot, local, policy));
      result.pass = comparison.pass && result.assertions === snapshot.metadata.assertions;
    } catch {
      // Reports contain counts and pinned provenance only. Errors can embed HTTP payloads or secrets.
    }
    console.log(`${name}: ${result.pass ? 'PASS' : 'FAIL'} (${result.phase}); responses=${result.responses ?? 0}, assertions failed=${result.assertionFailures ?? 0}, snapshot mismatches=${result.mismatches ?? 'unavailable'}`);
  }
  report.phase = 'collections';
  report.pass = report.collections.every(result => result.pass);
} catch {
  console.error(`Contract check failed during ${report.phase}`);
} finally {
  writeJson(reportFile, report);
  process.exitCode = report.pass ? 0 : 1;
}
