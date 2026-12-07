import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {buildAdmission19,admissionEndpoints} from '../scripts/build-admission19.mjs';
import {prepareAdmissionReport19,isMissingAdmissionRoute19} from '../scripts/compare-admission19.mjs';
import {scenarioAdmission19,admissionRoles,admissionStates} from '../fixtures/admission19.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {baseline,root} from '../scripts/common.mjs';
import {exactJson,compareRuns} from '../scripts/snapshot.mjs';
const built=buildAdmission19();
test('Admission has eight primary contracts, independent Bed support, and executable eight-role/anonymous assertions',()=>{
  assert.equal(admissionEndpoints.length,8);assert.equal(built.manifest.primaryEndpointCount,8);assert.equal(built.manifest.supportingEndpoints.length,2);
  const ids=new Set();for(const item of built.items){assert.ok(!ids.has(item.id));ids.add(item.id);for(const e of item.event)new Function(e.script.exec.join('\n'));}
  const allowed={186:['ADMIN','DOCTOR','RECEPTIONIST'],187:['ADMIN','DOCTOR','RECEPTIONIST'],188:['ADMIN','DOCTOR','PATIENT'],189:['ADMIN','DOCTOR'],190:['ADMIN','DOCTOR','RECEPTIONIST'],191:['ADMIN','DOCTOR','NURSE'],192:['ADMIN','DOCTOR','NURSE'],193:['ADMIN','DOCTOR','NURSE']};
  for(const [ep]of admissionEndpoints){const c=built.manifest.cases.filter(x=>x.endpoint===`EP-${ep}`);assert.equal(c.filter(x=>x.category==='role').length,9);assert.ok(c.some(x=>x.expectedStatus<300));assert.ok(c.some(x=>x.expectedStatus>=400));
    for(const role of admissionRoles)assert.equal(c.find(x=>x.id===`ADM19-${ep}-role-${role}`).expectedStatus,allowed[ep].includes(role)?ep===186?200:404:403);
    assert.equal(c.find(x=>x.id===`ADM19-${ep}-anonymous`).expectedStatus,401);
  }
  for(const c of built.manifest.cases.filter(c=>!c.primary))assert.equal(c.issue,24);
});
test('Admission covers all 16 state pairs, distinct workflow guards and real changed-price support',()=>{
  let transitions=0,allowed=0;
  for(const from of admissionStates)for(const to of admissionStates){const c=built.manifest.cases.find(x=>x.id===`ADM19-190-${from}-to-${to}`);assert.ok(c);transitions++;const valid=(from==='PENDING'&&(to==='ADMITTED'||to==='CANCELLED'))||(from==='ADMITTED'&&to==='DISCHARGED');assert.equal(c.expectedStatus,valid?200:400);if(valid)allowed++;else assert.equal(c.expectedText,`Cannot transition status from ${from} to ${to}`);}
  assert.equal(transitions,16);assert.equal(allowed,3);
  for(const id of ['ADM19-189-duplicate-mr-before-bed','ADM19-192-nurse-create','ADM19-193-edit-state-PENDING','ADM19-193-edit-state-CANCELLED','ADM19-190-flow-discharge-current-price-leap-two-days','ADM19-190-zero-discharge'])assert.ok(built.manifest.cases.some(x=>x.id===id));
  const ids=built.items.map(x=>x.id);assert.ok(ids.indexOf('ADM19-190-flow-admit')<ids.indexOf('ADM19-34-current-bed-price-changed'));assert.ok(ids.indexOf('ADM19-34-current-bed-price-changed')<ids.indexOf('ADM19-190-flow-discharge-current-price-leap-two-days'));
});
test('Admission fixture preserves FK ordering, independent beds, null conclusion and DB-backed NURSE',()=>{
  const seen=new Set(),rows=[...scenario('<bcrypt>'),...scenarioAdmission19()];
  for(const row of rows){assert.ok(!seen.has(row.alias));for(const value of Object.values(row.values))if(value?.ref)assert.ok(seen.has(value.ref),`${row.alias}: ${value.ref}`);seen.add(row.alias);}
  assert.equal(rows.find(x=>x.alias==='aRoleNURSE').values.role_name,'NURSE');assert.equal(rows.find(x=>x.alias==='aAccountNURSE').values.role_id.ref,'aRoleNURSE');
  assert.equal(rows.find(x=>x.alias==='aMR_flow').values.conclusion_type,null);assert.equal(rows.find(x=>x.alias==='aMR_flow').values.patient_id.ref,'aPatientOther');
  assert.equal(rows.find(x=>x.alias==='aBed_zero').values.price,0);assert.equal(rows.find(x=>x.alias==='aReq_vitals_CANCELLED').values.status,'CANCELLED');
});
const specs={cases:[
  {id:'create',expectedStatus:201,save:{alias:'aCreated_flow',path:'admissionId',pk:'admission_id'},volatile:[]},
  {id:'read',expectedStatus:200,volatile:[]},
  {id:'vital',expectedStatus:201,save:{alias:'aCreatedNurseVitals',path:'admissionRecordId',pk:'admission_record_id'},volatile:['recordDate']},
  {id:'list',expectedStatus:200,volatile:[],recordTimes:['aCreatedNurseVitals']},
  {id:'edit',expectedStatus:200,volatile:['recordDate']},
]};
function capture(target){
  const offset=target==='java'?0:1000,aliases={patient:1+offset,aMR_flow:2+offset,aBed_flow:3+offset,aVitals_vitals_ADMITTED:4+offset,aReq_vitals_ADMITTED:5+offset};
  const admission={admissionId:10+offset,patientId:aliases.patient,medRecordId:aliases.aMR_flow,bedId:aliases.aBed_flow,patientFullName:'Contract Patient',bedRoomCode:'CT19-ADMISSION',bedRoomPosition:null,admissionDate:'2028-02-28',dischargeDate:null,status:'PENDING',totalPrice:null};
  const createdDate=target==='java'?'2026-12-03T08:10:59.1234567':'2026-12-03T08:10:58.1234567';
  const vital={admissionRecordId:20+offset,admissionId:10+offset,bloodPressure:' 120/80 ',heartRate:0,temperature:-1.25,recordDate:createdDate};
  const persisted={...vital,recordDate:createdDate.slice(0,19)},seeded={...persisted,admissionRecordId:aliases.aVitals_vitals_ADMITTED,admissionId:aliases.aReq_vitals_ADMITTED,recordDate:'2026-11-03T10:00:00'};
  const response=(body,status=200)=>{const numbers={};return {status,format:'json',headers:{'content-type':'application/json'},body:exactJson(JSON.stringify(body),numbers),numbers};};
  return {metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same',collectionHash:'same',source:'live-http',finishedAt:'2026-12-03T08:11:00Z',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:specs.cases.map(c=>c.id)},aliases,cases:[{id:'create',response:response(admission,201)},{id:'read',response:response(admission)},{id:'vital',response:response(vital,201)},{id:'list',response:response([persisted,seeded])},{id:'edit',response:response({...persisted,heartRate:88})}]};
}
const compare=(a,b)=>{const j=prepareAdmissionReport19(a,specs),p=prepareAdmissionReport19(b,specs);return compareRuns(j.report,p.report,j.policy);};
test('Admission projection binds numeric IDs and Oracle DATE relation while preserving money/null/date/status/keys/header/list order',()=>{
  assert.equal(compare(capture('java'),capture('local')).pass,true);
  for(const change of [r=>r.cases[1].response.body.totalPrice=exactJson('0'),r=>r.cases[1].response.body.bedRoomPosition='',r=>delete r.cases[1].response.body.dischargeDate,r=>r.cases[1].response.body.admissionDate='2028-02-29',r=>r.cases[1].response.body.status='ADMITTED',r=>r.cases[1].response.body.extra=true,r=>r.cases[1].response.body={data:r.cases[1].response.body},r=>r.cases[1].response.headers['access-control-allow-origin']='*',r=>r.cases[3].response.body.reverse()]){const r=capture('local');change(r);assert.equal(compare(capture('java'),r).pass,false);}
});
test('Admission projection rejects unknown/string/marker IDs and missing/changed timestamp bindings',()=>{
  for(const change of [r=>r.cases[0].response.body.admissionId='1010',r=>r.cases[1].response.body.patientId=exactJson('999999'),r=>r.cases[1].response.body.bedId={$fixture:'aBed_flow',type:'number'},r=>r.cases[2].response.body.recordDate=null,r=>r.cases[3].response.body[0].recordDate='2026-12-03T08:10:59',r=>r.cases[4].response.body.recordDate='2026-12-03T08:10:58.1234567',r=>r.cases[3].response.body.shift()]){const r=capture('local');change(r);let rejected=false;try{rejected=!compare(capture('java'),r).pass;}catch{rejected=true;}assert.equal(rejected,true);}
});
test('Admission timestamp projection retains creation fraction precision and rejects out-of-window time',()=>{
  const r=capture('local');r.cases[2].response.body.recordDate='2026-12-03T08:10:58.123456';assert.equal(compare(capture('java'),r).pass,false);
  const old=capture('local');old.cases[2].response.body.recordDate='2000-01-01T00:00:00';assert.throws(()=>prepareAdmissionReport19(old,specs));
});
test('Admission missing-route classification cannot turn business 404 or 500 into pending',()=>{
  for(const route of ['admission-requests','admission-requests/1/records','admission-records/1','patients/1/admissions'])assert.equal(isMissingAdmissionRoute19({status:404,format:'json',body:{message:`The route api/${route} could not be found.`}}),true);
  for(const r of [{status:404,format:'text',body:'Admission request not found with id: 1'},{status:404,format:'json',body:{message:'Admission request not found with id: 1'}},{status:500,format:'json',body:{message:'The route api/admission-requests could not be found.'}},{status:404,format:'json',body:{message:'The route api/medical-records/1 could not be found.'}}])assert.equal(isMissingAdmissionRoute19(r),false);
});

test('Admission collection prerequisites compile and reject wrong origin/fixture before requests',()=>{
 const collection=JSON.parse(fs.readFileSync(path.join(root,'collections','admission.postman_collection.json')));const fn=new Function('pm',collection.event.flatMap(e=>e.script.exec).join('\n'));
 const pm=(baseUrl,version='issue19-admission-v1',ready='true')=>({environment:{get:key=>({baseUrl,a19FixtureVersion:version,fixtureReady:ready})[key]}});
 for(const baseUrl of ['http://127.0.0.1:18018','http://127.0.0.1:18019','http://localhost:18019'])assert.doesNotThrow(()=>fn(pm(baseUrl)));
 for(const p of [pm('https://remote.test'),pm('http://127.0.0.1:8080'),pm('http://127.0.0.1:18019','wrong'),pm('http://127.0.0.1:18019','issue19-admission-v1','false')])assert.throws(()=>fn(p));
});
