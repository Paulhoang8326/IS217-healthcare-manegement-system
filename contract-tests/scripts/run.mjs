import fs from 'node:fs';
import path from 'node:path';
import newman from 'newman';
import { execFileSync } from 'node:child_process';
import { baseline, root, runtime, readJson, writeJson, environmentValues, loopbackOrigin, hash, safeError } from './common.mjs';
import { captureResponse, sanitizedReport } from './snapshot.mjs';
import {verifyJar} from './verify-jar.mjs';
import {projectResponse} from './volatile.mjs';
import {readPinnedCapture48} from './pinned48.mjs';

export async function run(target, collectionName = 'bootstrap') {
  if (!['java', 'local'].includes(target) || !/^[a-z0-9-]+$/.test(collectionName)) throw new Error('Usage: node scripts/run.mjs java|local [collection-name]');
  const env = readJson(path.join(root, 'env', `${target}.json`));
  const values = environmentValues(env);
  const origin = loopbackOrigin(values.baseUrl);
  if (values.target !== target || values.fixtureVersion !== baseline.fixtureVersion || values.baselineCommit !== baseline.commit) throw new Error('Environment baseline/fixture mismatch');
  const collectionFile = path.join(root, 'collections', `${collectionName}.postman_collection.json`);
  const collectionText = fs.readFileSync(collectionFile, 'utf8');
  const state = readJson(path.join(runtime, `${target}.fixture-state.json`));
  const collectionHash = hash(collectionText);
  let javaEvidence;
  if (target === 'local' && process.env.CONTRACT_USE_PINNED_JAVA48 === '1') {
    const pinned = readPinnedCapture48(collectionName).metadata;
    if (pinned.collectionHash !== collectionHash || pinned.manifestHash !== state.manifestHash)
      throw new Error('Pinned capture and replay inputs differ');
    javaEvidence = { javaEvidence: 'pinned-java-capture', javaSourceArchiveSha256: pinned.javaSourceArchiveSha256,
      javaJarSha256: pinned.javaJarSha256, javaBuild: pinned.javaBuild };
  } else {
    const provenance = readJson(path.join(runtime, 'baseline-provenance.json'));
    if (provenance.commit !== baseline.commit) throw new Error('Source archive baseline mismatch');
    const build=verifyJar();
    const javaProcess=readJson(path.join(runtime,'java-process.json'));
    if(javaProcess.jarSha256!==build.jarSha256)throw new Error('Running Java process provenance differs from JAR');
    if(target==='java')process.kill(javaProcess.pid,0);
    javaEvidence = { javaSourceArchiveSha256: provenance.archiveSha256, javaJarSha256: build.jarSha256, javaBuild: build.method };
  }
  const collection = JSON.parse(collectionText);
  const policy=readJson(path.join(root,'normalization.json'));
  const projectionContext={aliases:state.aliases,jwtSecret:readJson(path.join(runtime,'secrets.json')).jwt,bindings:new Map()};
  // No HTTP mutation is sent until the responding server proves it serves this fixture.
  const identity = await fetch(`${origin}/api/doctor-schedules/${values.schedule}`, {
    headers: { Authorization: `Bearer ${values.tokenADMIN}` }, redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const body = await identity.json();
  if (identity.status !== 200 || body.note !== 'contract18-v2' || body.doctorId !== Number(values.doctor) || body.scheduleDate !== values.fixtureDate)
    throw new Error('HTTP server did not prove test fixture identity');
  const results = [];
  const transportErrors = [];
  const failures = [];
  const startedAt = new Date().toISOString();
  const summary = await new Promise((resolve, reject) => {
    const runner = newman.run({ collection, environment: env, reporters: [], timeoutRequest: 10000, timeoutScript: 5000, timeout: 180000,
      ignoreRedirects: true, insecure: false, workingDir: root }, (error, result) => error ? reject(error) : resolve(result));
    runner.on('request', (error, args) => {
      const id = args.item.id;
      if (error) { transportErrors.push({ id, error: safeError(error) }); return; }
      try { projectionContext.nowSeconds=Math.floor(Date.now()/1000);results.push({ id, name: args.item.name, method: args.request.method, response: projectResponse(captureResponse(args.response),policy.cases[id]??[],projectionContext) }); }
      catch (captureError) { transportErrors.push({ id, error: safeError(captureError) }); }
    });
    runner.on('assertion', (error, args) => { if (error) failures.push({ id: args.item?.id, assertion: args.assertion, message: error.message }); });
  });
  const repoRoot=fs.existsSync(path.resolve(root,'../../../backend/composer.json')) ? path.resolve(root,'../../..') : path.resolve(root,'..');
  const phpCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:repoRoot,encoding:'utf8'}).trim();
  const report = { metadata: { target, baselineCommit: baseline.commit, phpCommit,
    fixtureVersion: baseline.fixtureVersion, manifestHash: state.manifestHash, collectionHash, startedAt, finishedAt: new Date().toISOString(),
    source: 'live-http', ...javaEvidence, fixtureSeededAt: state.seededAt, assertions: summary.run.stats.assertions.total,
    assertionFailures: summary.run.stats.assertions.failed, transportErrors: transportErrors.length,
    runtimeFailures: summary.run.failures.length, expectedCaseIds: collection.item.map(x => x.id), node: process.version }, aliases: state.aliases, cases: results, failures, transportErrors };
  const secrets = Object.entries(values).filter(([key]) => /token|secret|password/i.test(key)).map(([,value]) => value);
  const output = path.join(root, 'reports', `${target}-${collectionName}.json`);
  const safe = sanitizedReport(report, secrets);
  writeJson(output, safe);
  const failed = summary.run.failures.length || transportErrors.length || safe.metadata.redactions || results.length !== collection.item.length;
  console.log(`${target}/${collectionName}: ${results.length} responses, ${report.metadata.assertions} assertions, ${report.metadata.assertionFailures} assertion failures, ${transportErrors.length} transport errors. ${failed ? 'FAIL' : 'PASS'}`);
  console.log(`Sanitized response-only report: reports/${target}-${collectionName}.json`);
  return { report, failed: Boolean(failed) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'scripts', 'run.mjs')) {
  try { if ((await run(process.argv[2], process.argv[3])).failed) process.exitCode = 1; }
  catch (error) { console.error(`Contract run failed: ${safeError(error)}; check readiness, fixture and private env configuration.`); process.exitCode = 1; }
}
