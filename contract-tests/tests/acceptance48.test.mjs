import assert from 'node:assert/strict';
import test from 'node:test';
import { compareAcceptance } from '../scripts/acceptance48.mjs';
import { exactJson } from '../scripts/snapshot.mjs';
import { readFileSync } from 'node:fs';
import { evidence48, readPinnedCapture48 } from '../scripts/pinned48.mjs';

const baselineCommit = 'a'.repeat(40);
const policy = { baselineCommit, cases: {} };
const capture = (status, value) => {
  if (typeof value === 'string') return { status, format: 'text', headers: {'content-type':'text/plain'},
    body: value, rawTextBase64: Buffer.from(value).toString('base64') };
  const numbers = {};
  return { status, format: 'json', headers: {'content-type':'application/json'}, body: exactJson(JSON.stringify(value), numbers), numbers };
};
const run = (target, value, status = 200) => {
  const day = target === 'java' ? '01' : '02';
  return { aliases: { doctor: target === 'java' ? 17 : 33 }, cases: [{ id: 'case1', response: capture(status, value) }],
    metadata: { target, source:'live-http', baselineCommit, fixtureVersion:'fixture', manifestHash:'manifest',
      collectionHash:'collection', expectedCaseIds:['case1'], assertionFailures:0, runtimeFailures:0,
      startedAt:'2026-12-' + day + 'T12:00:00.500Z', finishedAt:'2026-12-' + day + 'T12:00:02.500Z' } };
};
const evaluate = (expected, actual, scope) => compareAcceptance({ suite:'example', java:run('java', expected),
  php:run('local', actual), policy, scope });

test('scoped numeric IDs require a bound entity and leave unlisted fields strict', () => {
  const scope = { case1:{ ids:{ '/body/doctorId':[['alias','doctor']] } } };
  const expected = { doctorId:17, amount:2501 };
  const actual = { doctorId:33, amount:2501 };
  const accepted = evaluate(expected, actual, scope);
  assert.equal(accepted.strict.differences.length, 1);
  assert.equal(accepted.remaining.length, 0);
  assert.equal(accepted.pass, true);
  for (const bad of [{ doctorId:34 }, { doctorId:'33' }, { amount:2502 }, { invoiceId:33 }]) {
    assert.equal(evaluate(expected, { ...actual, ...bad }, scope).pass, false);
  }
  assert.equal(evaluate(expected, actual, { case2:scope.case1 }).pass, false);
});

test('dynamic timestamp requires valid precision, in-window values and event order', () => {
  const scope = { case1:{ timestamps:['/body/createdAt','/body/paidAt'] } };
  const expected = { createdAt:'2026-12-01T12:00:00.5123457', paidAt:'2026-12-01T12:00:01', fixtureDate:'2028-01-01' };
  const actual = { ...expected, createdAt:'2026-12-02T12:00:00', paidAt:'2026-12-02T12:00:01.123456' };
  assert.equal(evaluate(expected, actual, scope).pass, true);
  for (const bad of [{ createdAt:'2026-12-02T12:00:01.900000' }, { createdAt:null },
    { createdAt:'2026-12-02T12:00:00.1234567' }, { createdAt:'2026-12-03T12:00:00' },
    { createdAt:'2026-12-02T24:00:00' }, { fixtureDate:'2028-01-02' }]) {
    assert.equal(evaluate(expected, { ...actual, ...bad }, scope).pass, false);
  }
});

test('ordering preserves page metadata, membership, and member payloads', () => {
  const x = { name:'One', amount:1 }, y = { name:'Two', amount:2 };
  const expected = { content:[x,y], total:2 };
  const actual = { content:[y,x], total:2 };
  const scope = { case1:{ ordering:{ '/body/content':'name' } } };
  assert.equal(evaluate(expected, actual, scope).pass, true);
  for (const bad of [{total:3}, {content:[y,y]}, {content:[y,{...x,amount:2}]}]) {
    assert.equal(evaluate(expected, { ...actual,...bad }, scope).pass, false);
  }
});

test('database diagnostic requires exact backend error variants and linked rollback checks', () => {
  const java = run('java', 'Oracle overflow NOTE', 500);
  const php = run('local', 'MySQL overflow NOTE', 500);
  const scope = { case1:{ diagnostic:{ javaPattern:'^Oracle overflow NOTE$', phpText:'MySQL overflow NOTE',
    checks:['number of rows'] } } };
  const states = [java,php].map(({ metadata:m }) => ({ target:m.target,suite:'example',pass:true,
    checkedAt:m.finishedAt,collectionHash:m.collectionHash,manifestHash:m.manifestHash,
    checks:[{name:'number of rows',actual:[[0]],expected:[[0]],pass:true}] }));
  const base = { suite:'example',java,php,policy,scope,states };
  assert.equal(compareAcceptance(base).pass, true);
  assert.equal(compareAcceptance({...base,states:[]}).pass, false);
  assert.equal(compareAcceptance({...base,php:run('local','MySQL overflow OTHER',500)}).pass, false);
  assert.equal(compareAcceptance({...base,php:run('local','MySQL overflow NOTE',400)}).pass, false);
  const partial = structuredClone(states);
  partial[1].checks[0].actual = [[1]];
  assert.equal(compareAcceptance({...base,states:partial}).pass, false);
});

test('approval is limited to the reviewed cases on the pinned suites', () => {
  const scope = JSON.parse(readFileSync(new URL('../acceptance48-scope.json', import.meta.url)));
  assert.deepEqual(Object.keys(scope).sort(), Object.keys(evidence48).sort());
  let ordering = 0, diagnostics = 0;
  for (const [suite, cases] of Object.entries(scope)) {
    const capture = readPinnedCapture48(suite);
    for (const [id, entry] of Object.entries(cases)) {
      assert(capture.metadata.expectedCaseIds.includes(id), 'Unknown approved case');
      ordering += Object.keys(entry.ordering ?? {}).length;
      diagnostics += Number(Boolean(entry.diagnostic));
    }
  }
  assert.equal(ordering, 12);
  assert.equal(diagnostics, 5);
  assert.throws(() => readPinnedCapture48('scheduling'));
  assert.throws(() => readPinnedCapture48('appointment'));
});
