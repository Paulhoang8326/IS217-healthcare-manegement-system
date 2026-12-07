import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMedical19,mrEndpoints} from '../scripts/build-medical-record19.mjs';
import {scenarioMedical19,medicalScenarios} from '../fixtures/medical-record19.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {prepareMedical19,isMissingRoute19} from '../scripts/compare-medical-record19.mjs';
import {exactJson,compareRuns} from '../scripts/snapshot.mjs';
import {baseline} from '../scripts/common.mjs';
const built=buildMedical19();
test('MedicalRecord contract covers six primary APIs with seven roles + anonymous; supporting callers remain separate',()=>{
  assert.equal(mrEndpoints.length,6);assert.equal(built.manifest.primaryEndpointCount,6);
  const ids=new Set();
  for(const items of Object.values(built.suites))for(const item of items){assert.ok(!ids.has(item.id));ids.add(item.id);for(const e of item.event)new Function(e.script.exec.join('\n'));}
  for(const [n]of mrEndpoints){const c=built.manifest.cases.filter(c=>c.endpoint===`EP-${n}`);assert.equal(c.filter(x=>x.category==='role').length,8);assert.ok(c.some(x=>x.expectedStatus<300));assert.ok(c.some(x=>x.expectedStatus>=400));}
  assert.ok(built.manifest.cases.filter(c=>c.suite==='medical-record-services').every(c=>c.supportingCaller));
  assert.ok(built.manifest.cases.some(c=>c.category==='version'&&c.expectedStatus===409));
});
test('MedicalRecord fixture references resolve and preserves state/result/invoice matrices and snapshot amounts',()=>{
  const rows=[...scenario('<bcrypt>'),...scenarioMedical19()],seen=new Set();
  for(const row of rows){assert.ok(!seen.has(row.alias));for(const v of Object.values(row.values))if(v?.ref)assert.ok(seen.has(v.ref),`${row.alias}: ${v.ref}`);seen.add(row.alias);}
  for(const status of ['DRAFT','IN_PROGRESS','COMPLETED','LOCKED'])assert.ok(medicalScenarios.some(s=>s.status===status));
  assert.equal(rows.find(r=>r.alias==='mReq_billingMixed_lab').values.total_price,11000);
  assert.equal(rows.find(r=>r.alias==='lab').values.price,30000);
  assert.ok(!rows.some(r=>r.alias==='mInvoice_autoNoInvoice'));
  assert.equal(rows.find(r=>r.alias==='mInvoice_billingOver').values.received_amount,60000);
});
const manifest={cases:[{id:'MR19-161-create-doctor',suite:'medical-record',expectedStatus:201,save:{alias:'mCreatedDoctor',path:'medicalRecordId',pk:'med_record_id'},bindings:[],volatile:['createdAt']}]};
function capture(target,id) {
  const numbers={};const body=exactJson(JSON.stringify({medicalRecordId:id,doctorId:target==='java'?10:20,totalPrice:0,version:0,clinicalConclusion:null,clinicalNotes:'Synthetic notes',status:'DRAFT',createdAt:'2026-12-03T00:00:00.123'}),numbers);
  return {metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same',collectionHash:'same',source:'live-http',finishedAt:'2026-12-03T00:00:01Z',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:['MR19-161-create-doctor']},aliases:{doctor:target==='java'?10:20},cases:[{id:'MR19-161-create-doctor',response:{status:201,headers:{'content-type':'application/json'},format:'json',body,numbers}}]};
}
function compare(a,b){const j=prepareMedical19(a,manifest),p=prepareMedical19(b,manifest);return compareRuns(j.report,p.report,j.policy);}
test('MedicalRecord comparison aliases identifiers while retaining version, price, nulls, notes, key shape and precision',()=>{
  assert.equal(compare(capture('java',100),capture('local',200)).pass,true);
  for(const mutate of [
    b=>b.cases[0].response.body.version=exactJson('1'),b=>b.cases[0].response.body.totalPrice=exactJson('0.01'),
    b=>delete b.cases[0].response.body.clinicalConclusion,b=>b.cases[0].response.body.clinicalNotes='Changed',
    b=>b.cases[0].response.body.unknown=true,b=>b.cases[0].response.body.createdAt='2026-12-03T00:00:00.123000',
    b=>b.cases[0].response.headers['access-control-allow-origin']='*',
  ]){const b=capture('local',200);mutate(b);assert.equal(compare(capture('java',100),b).pass,false);}
});
test('MedicalRecord comparator rejects string ID, unsafe ID, invalid timestamp and missing captures',()=>{
  for(const mutate of [b=>b.cases[0].response.body.medicalRecordId='200',b=>b.cases[0].response.body.medicalRecordId=exactJson('9007199254740993'),b=>b.cases[0].response.body.createdAt='bad-date']){const b=capture('local',200);mutate(b);assert.throws(()=>prepareMedical19(b,manifest));}
  const b=capture('local',200);b.metadata.expectedCaseIds.push('missing');assert.throws(()=>compare(capture('java',100),b));
});
test('pending classifier recognizes missing Laravel route JSON, preserving business 404 and 500 as distinct failures',()=>{
  assert.equal(isMissingRoute19({status:404,format:'json',body:{message:'The route api/medical-records/123 could not be found.'}}),true);
  assert.equal(isMissingRoute19({status:404,format:'text',body:'Medical record not found with id: 123'}),false);
  assert.equal(isMissingRoute19({status:500,format:'json',body:{message:'The route api/medical-records/123 could not be found.'}}),false);
});
