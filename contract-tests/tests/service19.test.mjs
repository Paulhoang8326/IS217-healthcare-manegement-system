import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {buildService19,serviceEndpoints} from '../scripts/build-service19.mjs';
import {prepareServiceReport19,isMissingServiceRoute19} from '../scripts/compare-service19.mjs';
import {verifyServiceBytes19} from '../scripts/verify-service19.mjs';
import {managedServiceFiles19,isolateServiceFiles19} from '../scripts/service-pdf-files19.mjs';
import {scenarioService19,servicePdfIDs} from '../fixtures/service19.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {baseline,hash} from '../scripts/common.mjs';
import {exactJson,compareRuns} from '../scripts/snapshot.mjs';
const built=buildService19();
test('Service covers exactly nine endpoint contracts and complete seven-role/anonymous matrix with executable assertions',()=>{
  assert.equal(serviceEndpoints.length,9);const ids=new Set();
  for(const items of Object.values(built.suites))for(const item of items){assert.ok(!ids.has(item.id));ids.add(item.id);for(const e of item.event)new Function(e.script.exec.join('\n'));}
  for(const [ep]of serviceEndpoints){const c=built.manifest.cases.filter(x=>x.endpoint===`EP-${ep}`);assert.equal(c.filter(x=>x.category==='role').length,8);assert.ok(c.some(x=>x.expectedStatus===200));assert.ok(c.some(x=>x.expectedStatus>=400));}
  assert.equal(built.manifest.cases.find(c=>c.id==='SVC19-181-duplicate-400').expectedStatus,400);
  assert.equal(built.manifest.cases.find(c=>c.id==='SVC19-177-note-db-limit').expectedStatus,500);
});
test('Service fixture FK order, paid visibility/status variants and snapshot decimals remain explicit',()=>{
  const rows=[...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioService19()],seen=new Set();
  for(const r of rows){assert.ok(!seen.has(r.alias));for(const v of Object.values(r.values))if(v?.ref)assert.ok(seen.has(v.ref),`${r.alias}: ${v.ref}`);seen.add(r.alias);}
  const page=rows.filter(r=>r.table==='medical_service_request'&&r.values.med_record_id?.ref==='sMR_page');assert.equal(page.length,6);
  assert.equal(page.filter(r=>r.values.payment_status==='PAID').length,3);assert.equal(page.filter(r=>r.values.payment_status==='UNPAID').length,3);
  assert.equal(rows.find(r=>r.alias==='sReq_snapshot_0').values.total_price,11005.25);
  assert.equal(rows.find(r=>r.alias==='sServiceInactive').values.is_active,0);assert.equal(rows.find(r=>r.alias==='sServiceZero').values.price,0);
});
const specs={cases:[{id:'create',expectedStatus:200,save:{alias:'sCreatedRequest',path:'data.medServiceRequestId',pk:'med_ser_req_id'},volatile:['data.createdAt']},{id:'read',expectedStatus:200,save:null,volatile:['data.createdAt']}]};
function capture(target,id){
  const make=()=>{const numbers={},body=exactJson(JSON.stringify({success:true,message:'Success',data:{medServiceRequestId:id,medRecordId:target==='java'?10:20,requestCode:target==='java'?'AAAA1111-A':'BBBB2222-B',totalPrice:1263,status:'NOT_COLLECTED',note:null,createdAt:'2026-12-03T00:00:00.123'}}),numbers);return {status:200,headers:{'content-type':'application/json'},format:'json',body,numbers};};
  return {metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same',collectionHash:'same',source:'live-http',finishedAt:'2026-12-03T00:00:01Z',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:['create','read']},aliases:{sMR_create:target==='java'?10:20},cases:['create','read'].map(id=>({id,response:make()}))};
}
const compare=(a,b)=>{const j=prepareServiceReport19(a,specs),p=prepareServiceReport19(b,specs);return compareRuns(j.report,p.report,j.policy);};
test('Service projection permits bound IDs/codes only while preserving price/status/null/key/header/time precision',()=>{
  assert.equal(compare(capture('java',100),capture('local',200)).pass,true);
  for(const change of [b=>b.cases[1].response.body.data.totalPrice=exactJson('1263.01'),b=>b.cases[1].response.body.data.note='',b=>delete b.cases[1].response.body.data.note,b=>b.cases[1].response.body.data.extra=true,b=>b.cases[1].response.body.data.status='PAID',b=>b.cases[1].response.body.data.currency='USD',b=>b.cases[1].response.headers['access-control-allow-origin']='*',b=>b.cases[1].response.body.data.createdAt='2026-12-03T00:00:00.123000']){const b=capture('local',200);change(b);assert.equal(compare(capture('java',100),b).pass,false);}
});
test('Service generated code must keep string type, format and create/read binding',()=>{
  for(const change of [b=>b.cases[0].response.body.data.requestCode='bad-code',b=>b.cases[1].response.body.data.requestCode='CCCC3333-C',b=>b.cases[1].response.body.data.requestCode={$generated:{kind:'serviceRequestCode',binding:'sCreatedRequest'}},b=>b.cases[0].response.body.data.medServiceRequestId='200']){const b=capture('local',200);change(b);assert.throws(()=>prepareServiceReport19(b,specs));}
});
function pdfRun(bytes){return {metadata:{expectedCaseIds:['pdf']},aliases:{sPdfUnknown:123},cases:[{id:'pdf',response:{status:200,format:'binary',headers:{'content-type':'application/pdf','content-disposition':'attachment; filename="service_123.pdf"'},body:{base64:bytes.toString('base64'),bytes:bytes.length,sha256:hash(bytes)}}}]};}
const pdfManifest={cases:[{id:'pdf',pdf:{requestAlias:'sPdfUnknown',bytes:3,sha256:hash(Buffer.from([0,255,1]))}}]};
test('PDF byte verifier checks expected bytes independently of equal Java/PHP captures',()=>{
  assert.equal(verifyServiceBytes19(pdfRun(Buffer.from([0,255,1])),pdfManifest).pass,true);
  assert.equal(verifyServiceBytes19(pdfRun(Buffer.from([0,255,2])),pdfManifest).pass,false);
  assert.equal(verifyServiceBytes19(pdfRun(Buffer.from([0,255])),pdfManifest).pass,false);
  const json=pdfRun(Buffer.from([0,255,1]));json.cases[0].response.format='json';assert.equal(verifyServiceBytes19(json,pdfManifest).pass,false);
  const fakeHash=pdfRun(Buffer.from([0,255,1]));fakeHash.cases[0].response.body.sha256='fake';assert.equal(verifyServiceBytes19(fakeHash,pdfManifest).pass,false);
});
test('controlled PDF paths reject traversal/nonpositive IDs and define only six fixture files',()=>{
  const aliases={...servicePdfIDs,sReq_page_0:100};assert.equal(managedServiceFiles19(aliases).length,6);
  for(const n of [-1,NaN,Infinity,'../x'])assert.throws(()=>managedServiceFiles19({...aliases,sPdfUnknown:n}));
});
test('controlled synthetic upload isolation restores preexisting bytes and removes only newly created files',()=>{
  const a=Object.fromEntries(['sPdfRole','sPdfUnknown','sPdfEmpty','sPdfBinary','sReq_page_0','sPdfMissing'].map((key,i)=>[key,2140099201+i]));
  const files=managedServiceFiles19(a);for(const x of files)assert.equal(fs.existsSync(x.file),false,'Test path already exists; refusing to overwrite');
  fs.mkdirSync(path.dirname(files[0].file),{recursive:true});const before=Buffer.from([0,255,1,2,3]);fs.writeFileSync(files[0].file,before);
  let restore;
  try{restore=isolateServiceFiles19('java',a);assert.equal(fs.existsSync(files[0].file),false);fs.writeFileSync(files[0].file,'overwritten');fs.writeFileSync(files[1].file,'new test upload');restore();assert.deepStrictEqual(fs.readFileSync(files[0].file),before);assert.equal(fs.existsSync(files[1].file),false);}
  finally{if(restore)restore();if(fs.existsSync(files[0].file))fs.unlinkSync(files[0].file);}
});

test('Service roles and pending classifier preserve result-read asymmetry and business errors',()=>{
 for(const ep of [181,185])assert.equal(built.manifest.cases.find(x=>x.id==='SVC19-'+ep+'-role-ADMIN').expectedStatus,404);
 assert.equal(built.manifest.cases.find(x=>x.id==='SVC19-182-technician-denied-existing-result').expectedStatus,403);
 assert.equal(isMissingServiceRoute19({status:404,format:'json',body:{message:'The route api/medical-service-results/123 could not be found.'}}),true);
 for(const r of [{status:404,format:'text',body:'Medical Service Request not found with id: 123'},{status:500,format:'json',body:{message:'The route api/medical-service-results/123 could not be found.'}}])assert.equal(isMissingServiceRoute19(r),false);
});
test('Service PDF checks reject wrong MIME/filename even with matching bytes',()=>{for(const [k,v]of [['content-type','application/octet-stream'],['content-disposition','attachment; filename="lab_123.pdf"']]){const r=pdfRun(Buffer.from([0,255,1]));r.cases[0].response.headers[k]=v;assert.equal(verifyServiceBytes19(r,pdfManifest).pass,false);}});

test('Service result IDs bind through actual med_service_result_id and stay numeric',()=>{
 const manifest={cases:[{id:'result',expectedStatus:200,save:{alias:'sCreatedResult',path:'data.medServiceResultId',pk:'med_service_result_id'},volatile:[]}]};
 const report=(target,id)=>({metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same',collectionHash:'same',source:'live-http',finishedAt:'2026-12-03T00:00:01Z',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:['result']},aliases:{},cases:[{id:'result',response:{status:200,format:'json',headers:{},body:exactJson(JSON.stringify({data:{medServiceResultId:id,resultData:'x'}}))}}]});
 const j=prepareServiceReport19(report('java',100),manifest),p=prepareServiceReport19(report('local',200),manifest);assert.equal(compareRuns(j.report,p.report,j.policy).pass,true);assert.throws(()=>prepareServiceReport19(report('local','200'),manifest));
});
test('Service PDF projection aliases only an exact expected filename and preserves bytes',()=>{
 const manifest={cases:[{id:'pdf',expectedStatus:200,volatile:[],pdf:{requestAlias:'sPdfUnknown',bytes:3,sha256:hash(Buffer.from([0,255,1]))}}]};
 const report=(target,id)=>{const r=pdfRun(Buffer.from([0,255,1]));r.aliases.sPdfUnknown=id;r.cases[0].response.headers['content-disposition']='attachment; filename="service_'+id+'.pdf"';r.metadata={...capture(target,id).metadata,expectedCaseIds:['pdf']};return r;};
 const j=prepareServiceReport19(report('java',123),manifest),p=prepareServiceReport19(report('local',456),manifest);assert.equal(compareRuns(j.report,p.report,j.policy).pass,true);
 const bad=report('local',456);bad.cases[0].response.headers['content-disposition']='attachment; filename="wrong.pdf"';const x=prepareServiceReport19(bad,manifest);assert.equal(compareRuns(j.report,x.report,j.policy).pass,false);
});
