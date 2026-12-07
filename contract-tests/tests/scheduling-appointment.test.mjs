import test from 'node:test';
import assert from 'node:assert/strict';
import {build19,endpoints} from '../scripts/build-scheduling-appointment.mjs';
import {prepareComparison19} from '../scripts/compare19.mjs';
import {compareRuns,exactJson} from '../scripts/snapshot.mjs';
import {baseline} from '../scripts/common.mjs';
const built=build19();

test('#19 covers exactly the 15 requested endpoints with executable assertions and full role matrices',()=>{
  assert.equal(endpoints.length,15);
  assert.equal(new Set(built.cases.map(c=>c.endpoint)).size,15);
  assert.equal(new Set(built.cases.map(c=>c.id)).size,built.cases.length);
  for(const [n]of endpoints) {
    const cases=built.cases.filter(c=>c.endpoint===`EP-${n}`);
    assert.ok(cases.some(c=>c.expectedStatus>=400));
    if(![147,151].includes(n))assert.ok(cases.some(c=>c.expectedStatus<300));
    if(n!==160)assert.equal(cases.filter(c=>c.category==='role').length,8);
  }
  for(const items of Object.values(built.suites))for(const item of items) {
    assert.ok(item.request.url.startsWith('{{baseUrl}}/api/'));
    assert.ok(item.event[0].script.exec.length>=2);
    new Function(item.event[0].script.exec.join('\n'));
  }
  assert.equal(built.cases.find(c=>c.id==='SA19-149-cancel-releases-slot').suite,'appointment');
});

function capture(target,id=100) {
  const body=JSON.stringify({appointmentId:id,patientId:target==='java'?10:20,feePrice:150000,createdAt:'2026-12-03T00:00:00.123',appointmentCode:target==='java'?'APT-ABC12345':'APT-XYZ67890',paidAt:null});
  const numbers={};const parsed=exactJson(body,numbers);
  return {metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same-fixture',collectionHash:'same-collection',source:'live-http',finishedAt:'2026-12-03T00:00:01Z',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:['SA19-152-online']},aliases:{s19Patient_online:target==='java'?10:20},cases:[{id:'SA19-152-online',response:{status:201,headers:{'content-type':'application/json'},format:'json',body:parsed,numbers}}]};
}
const manifest={cases:[{id:'SA19-152-online',suite:'appointment',expectedStatus:201,save:{alias:'s19CreatedOnline',field:'appointmentId',code:true},volatile:['createdAt'],expectedText:null}]};
function compare(a,b) {
  const left=prepareComparison19(a,manifest),right=prepareComparison19(b,manifest);
  return compareRuns(left.report,right.report,left.policy);
}
test('explicit aliases allow generated IDs/code differences but keep semantic price/null/keys/status/type',()=>{
  assert.equal(compare(capture('java',100),capture('local',200)).pass,true);
  for(const mutate of [
    b=>b.cases[0].response.body.feePrice=exactJson('149999'),
    b=>delete b.cases[0].response.body.paidAt,
    b=>b.cases[0].response.body.extra=true,
    b=>b.cases[0].response.status=200,
    b=>b.cases[0].response.body.feePrice='150000',
    b=>b.cases[0].response.body.patientId=exactJson('999'),
    b=>b.cases[0].response.headers['content-type']='application/json;charset=UTF-8',
    b=>b.cases[0].response.body.createdAt='2026-12-03T00:00:00.123000',
  ]) {const b=capture('local',200);mutate(b);assert.equal(compare(capture('java',100),b).pass,false);}
});
test('malformed generated codes and nonnumeric generated IDs fail closed',()=>{
  for(const mutate of [b=>b.cases[0].response.body.appointmentCode='APT-short',b=>b.cases[0].response.body.appointmentId='200']) {
    const b=capture('local',200);mutate(b);assert.throws(()=>prepareComparison19(b,manifest));
  }
});
test('capture metadata and missing requests prevent false parity',()=>{
  const b=capture('local',200);b.metadata.collectionHash='other';assert.throws(()=>compare(capture('java',100),b));
  const c=capture('local',200);c.metadata.expectedCaseIds.push('missing');assert.throws(()=>compare(capture('java',100),c));
});

test('Scheduling final review covers UTC today and real inactive/account fallback behavior',()=>{
 for(const id of ['SA19-146-today-inclusive','SA19-146-inactive-doctor-reactivates','SA19-146-account-id-fallback','SA19-150-update-account-id-fallback'])assert.ok(built.cases.some(c=>c.id===id));
});
