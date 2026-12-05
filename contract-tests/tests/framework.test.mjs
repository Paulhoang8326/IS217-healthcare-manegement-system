import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import newman from 'newman';
import { captureResponse, normalize, compareRuns, sanitizedReport } from '../scripts/snapshot.mjs';
import { signToken, root, baseline, readJson, loopbackOrigin } from '../scripts/common.mjs';
import { collection } from '../scripts/build-collection.mjs';
import { scenario, roles } from '../fixtures/scenario.mjs';

const capture = (body, type = 'application/json', extra = []) => captureResponse({ code: 200, stream: Buffer.from(body), headers: { all: () => [{ key: 'Content-Type', value: type }, ...extra] } });
function run(target, response) { return { metadata: { target, source: 'live-http', baselineCommit: baseline.commit, fixtureVersion: 'v1', manifestHash: 'manifest', collectionHash: 'collection', expectedCaseIds: ['one'], assertionFailures: 0, runtimeFailures: 0, transportErrors: 0, redactions: 0 }, aliases: {}, cases: [{ id: 'one', response }] }; }
const policy = { baselineCommit: baseline.commit, cases: {} };
test('adjacent large numbers and fine decimals remain distinguishable', () => {
  for (const [a, b] of [['9007199254740992', '9007199254740993'], ['0.12345678901234567890', '0.12345678901234567891']])
    assert.notDeepEqual(capture(`{"n":${a}}`), capture(`{"n":${b}}`));
});
test('equivalent JSON decimal notations compare equally', () => assert.deepEqual(capture('{"n":1.00}'), capture('{"n":1e0}')));
test('numeric token cannot collide with user JSON object or string', () => {
  assert.notDeepEqual(capture('{"n":1}'), capture('{"n":{"$number":"1e0"}}'));
  assert.notDeepEqual(capture('{"n":1}'), capture('{"n":"1"}'));
});
test('null, missing keys, array order, extra fields remain significant', () => {
  for (const [a,b] of [['{"n":null}','{}'], ['[1,2]','[2,1]'], ['{"n":1}','{"n":1,"extra":true}']])
    assert.equal(compareRuns(run('java',capture(a)),run('local',capture(b)),policy).pass,false);
});
test('only whitelisted fixture IDs normalize; numeric type stays checked', () => {
  const rules=[{path:'/body/id',kind:'fixtureId',aliases:['doctor']}];
  assert.deepEqual(normalize(capture('{"id":2}'),rules,{doctor:2}),normalize(capture('{"id":97}'),rules,{doctor:97}));
  assert.throws(()=>normalize(capture('{"id":"2"}'),rules,{doctor:2}));
  assert.throws(()=>normalize(capture('{"id":3}'),rules,{doctor:2}));
});
test('headers include CORS credentials and disposition', () => {
  assert.equal(capture('ok','text/plain',[{key:'Access-Control-Allow-Credentials',value:'true'}]).headers['access-control-allow-credentials'],'true');
  assert.notDeepEqual(capture('ok','text/plain'),capture('ok','text/html'));
});
test('PDF bytes and HTML are retained without text conversion', () => {
  const pdf = capture('%PDF-1.4\n\u0000\u0001','application/pdf',[{key:'Content-Disposition',value:'attachment; filename=test.pdf'}]);
  assert.equal(pdf.format,'binary'); assert.equal(Buffer.from(pdf.body.base64,'base64').toString(),'%PDF-1.4\n\u0000\u0001');
  assert.equal(capture('<html>test</html>','text/html').body,'<html>test</html>');
});
test('PDF filename normalization replaces only the known fixture ID', () => {
  const rules=[{path:'/headers/content-disposition',kind:'fixtureFilename',aliases:['lab']}];
  const a=capture('%PDF-1.4','application/pdf',[{key:'Content-Disposition',value:'attachment; filename="lab_2.pdf"'}]);
  const b=capture('%PDF-1.4','application/pdf',[{key:'Content-Disposition',value:'attachment; filename="lab_98.pdf"'}]);
  assert.deepEqual(normalize(a,rules,{lab:2}),normalize(b,rules,{lab:98}));
  assert.throws(()=>normalize(b,rules,{lab:3}));
});
test('redacted JWT captures fail closed instead of producing false parity', () => {
  const token=signToken('synthetic-unit-test',{sub:'synthetic',roleName:'ADMIN',iat:1,exp:10});
  const a=sanitizedReport(run('java',capture(JSON.stringify({token}))),[]);
  assert.equal(a.metadata.redactions,1); assert.ok(!JSON.stringify(a).includes(token));
  assert.throws(()=>compareRuns(a,{...a,metadata:{...a.metadata,target:'local'}},policy));
});
test('transport errors, non-live provenance and incomplete captures are rejected', () => {
  for(const patch of [{transportErrors:1},{source:'mock'}]) { const a=run('java',capture('{}'));Object.assign(a.metadata,patch);assert.throws(()=>compareRuns(a,run('local',capture('{}')),policy)); }
  const a=run('java',capture('{}'));a.metadata.expectedCaseIds.push('missing');assert.throws(()=>compareRuns(a,run('local',capture('{}')),policy));
});
test('runtime/assertion failures never pass comparison', () => {const a=run('java',capture('{}'));a.metadata.runtimeFailures=1;assert.equal(compareRuns(a,run('local',capture('{}')),policy).pass,false);});
test('loopback origin rejects remote hosts and URL credentials', () => { assert.equal(loopbackOrigin('http://127.0.0.1:18018'),'http://127.0.0.1:18018'); for(const u of ['https://example.com','http://user:pass@localhost','http://localhost/path'])assert.throws(()=>loopbackOrigin(u)); });
test('fixture aliases are unique and references resolve in insertion order', () => {
  const seen=new Set();for(const row of scenario('hash')) {assert.ok(!seen.has(row.alias));for(const v of Object.values(row.values))if(v?.ref)assert.ok(seen.has(v.ref),v.ref);seen.add(row.alias);}
});
test('fixtures have seven roles, correct lab date and four report boundaries', () => {
  const rows=scenario('hash');assert.equal(rows.filter(r=>r.table==='role').length,roles.length);
  const lab=rows.find(r=>r.alias==='labResult');assert.ok(lab.values.result_date);assert.ok(!('created_at' in lab.values));
  assert.equal(rows.find(r=>r.alias==='invoiceOnline').values.total_price % 1,0);
  const dates=new Set(rows.filter(r=>r.table==='payment_transaction').map(r=>r.values.transaction_date.timestamp));
  for(const boundary of ['2026-11-30T23:59:59.999999','2026-12-01T00:00:00.000000','2026-12-01T23:59:59.999999','2026-12-02T00:00:00.000000','2026-12-01T12:00:00.000000'])assert.ok(dates.has(boundary));
});
test('generated collections match files, compile and have unique IDs', () => {
  for(const [name,probes] of [['bootstrap',false],['runtime-probes',true],['controlled-smoke','smoke']]) {
    const c=collection(probes);assert.deepEqual(readJson(path.join(root,'collections',`${name}.postman_collection.json`)),c);
    assert.equal(new Set(c.item.map(x=>x.id)).size,c.item.length);
    for(const item of [c,...c.item]) for(const e of item.event??[])new vm.Script(e.script.exec.join('\n'));
  }
  for(const target of ['java','local'])for(const v of readJson(path.join(root,'env',`${target}.example.json`)).values)if(/token|password|secret/i.test(v.key))assert.equal(v.value,'');
  assert.ok(fs.existsSync(path.join(root,'normalization.json')));
});
test('Newman propagates a failed assertion (local harness only, no Java parity claim)', async () => {
  const server=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end('{"nested":{"value":null},"amount":1}');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {const summary=await new Promise((resolve,reject)=>newman.run({reporters:[],collection:{info:{name:'unit-harness',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},item:[{name:'intentional failure',request:{method:'GET',url:`http://127.0.0.1:${server.address().port}`},event:[{listen:'test',script:{exec:["pm.test('intentional failure',()=>pm.expect(pm.response.code).to.eql(418));"]}}]}]}},(e,s)=>e?reject(e):resolve(s)));assert.equal(summary.run.stats.assertions.failed,1);assert.ok(summary.run.failures.length);}finally {await new Promise(resolve=>server.close(resolve));}
});
