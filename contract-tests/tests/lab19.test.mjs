import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {buildLab19,labEndpoints} from '../scripts/build-lab19.mjs';
import {prepareLabReport19} from '../scripts/compare-lab19.mjs';
import {verifyLabBytes19} from '../scripts/verify-lab19.mjs';
import {managedLabFiles19,isolateLabFiles19} from '../scripts/lab-pdf-files19.mjs';
import {scenarioLab19,labPdfIDs} from '../fixtures/lab19.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {baseline,hash} from '../scripts/common.mjs';
import {exactJson,compareRuns} from '../scripts/snapshot.mjs';
const built=buildLab19();
test('Lab covers exactly ten endpoint contracts and complete seven-role/anonymous matrix with executable assertions',()=>{
  assert.equal(labEndpoints.length,10);const ids=new Set();
  for(const items of Object.values(built.suites))for(const item of items){assert.ok(!ids.has(item.id));ids.add(item.id);for(const e of item.event)new Function(e.script.exec.join('\n'));}
  for(const [ep]of labEndpoints){const c=built.manifest.cases.filter(x=>x.endpoint===`EP-${ep}`);assert.equal(c.filter(x=>x.category==='role').length,8);assert.ok(c.some(x=>x.expectedStatus===200));assert.ok(c.some(x=>x.expectedStatus>=400));}
  assert.equal(built.manifest.cases.find(c=>c.id==='LAB19-172-duplicate-409').expectedStatus,409);
  assert.equal(built.manifest.cases.find(c=>c.id==='LAB19-167-note-db-limit').expectedStatus,500);
});
test('Lab fixture FK order, paid visibility/status variants and snapshot decimals remain explicit',()=>{
  const rows=[...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioLab19()],seen=new Set();
  for(const r of rows){assert.ok(!seen.has(r.alias));for(const v of Object.values(r.values))if(v?.ref)assert.ok(seen.has(v.ref),`${r.alias}: ${v.ref}`);seen.add(r.alias);}
  const page=rows.filter(r=>r.table==='lab_test_request'&&r.values.med_record_id?.ref==='lMR_page');assert.equal(page.length,6);
  assert.equal(page.filter(r=>r.values.payment_status==='PAID').length,3);assert.equal(page.filter(r=>r.values.payment_status==='UNPAID').length,3);
  assert.equal(rows.find(r=>r.alias==='lReq_snapshot_0').values.total_price,11005.25);
  assert.equal(rows.find(r=>r.alias==='lLabInactive').values.is_active,0);assert.equal(rows.find(r=>r.alias==='lLabZero').values.price,0);
});
const specs={cases:[{id:'create',expectedStatus:200,save:{alias:'lCreatedRequest',path:'data.labTestRequestId',pk:'lab_test_request_id'},volatile:['data.createdAt']},{id:'read',expectedStatus:200,save:null,volatile:['data.createdAt']}]};
function capture(target,id){
  const make=()=>{const numbers={},body=exactJson(JSON.stringify({success:true,message:'Success',data:{labTestRequestId:id,medRecordId:target==='java'?10:20,requestCode:target==='java'?'LTR-AAAA1111':'LTR-BBBB2222',totalPrice:1263,status:'NOT_COLLECTED',note:null,createdAt:'2026-12-03T00:00:00.123'}}),numbers);return {status:200,headers:{'content-type':'application/json'},format:'json',body,numbers};};
  return {metadata:{target,baselineCommit:baseline.commit,fixtureVersion:baseline.fixtureVersion,manifestHash:'same',collectionHash:'same',source:'live-http',finishedAt:'2026-12-03T00:00:01Z',transportErrors:0,redactions:0,runtimeFailures:0,assertionFailures:0,expectedCaseIds:['create','read']},aliases:{lMR_create:target==='java'?10:20},cases:['create','read'].map(id=>({id,response:make()}))};
}
const compare=(a,b)=>{const j=prepareLabReport19(a,specs),p=prepareLabReport19(b,specs);return compareRuns(j.report,p.report,j.policy);};
test('Lab projection permits bound IDs/codes only while preserving price/status/null/key/header/time precision',()=>{
  assert.equal(compare(capture('java',100),capture('local',200)).pass,true);
  for(const change of [b=>b.cases[1].response.body.data.totalPrice=exactJson('1263.01'),b=>b.cases[1].response.body.data.note='',b=>delete b.cases[1].response.body.data.note,b=>b.cases[1].response.body.data.extra=true,b=>b.cases[1].response.body.data.status='PAID',b=>b.cases[1].response.headers['access-control-allow-origin']='*',b=>b.cases[1].response.body.data.createdAt='2026-12-03T00:00:00.123000']){const b=capture('local',200);change(b);assert.equal(compare(capture('java',100),b).pass,false);}
});
test('Lab generated code must keep string type, format and create/read binding',()=>{
  for(const change of [b=>b.cases[0].response.body.data.requestCode='bad-code',b=>b.cases[1].response.body.data.requestCode='LTR-CCCC3333',b=>b.cases[1].response.body.data.requestCode={$generated:{kind:'labRequestCode',binding:'lCreatedRequest'}},b=>b.cases[0].response.body.data.labTestRequestId='200']){const b=capture('local',200);change(b);assert.throws(()=>prepareLabReport19(b,specs));}
});
function pdfRun(bytes){return {metadata:{expectedCaseIds:['pdf']},aliases:{lPdfUnknown:123},cases:[{id:'pdf',response:{status:200,format:'binary',headers:{'content-type':'application/pdf','content-disposition':'attachment; filename="lab_123.pdf"'},body:{base64:bytes.toString('base64'),bytes:bytes.length,sha256:hash(bytes)}}}]};}
const pdfManifest={cases:[{id:'pdf',pdf:{requestAlias:'lPdfUnknown',bytes:3,sha256:hash(Buffer.from([0,255,1]))}}]};
test('PDF byte verifier checks expected bytes independently of equal Java/PHP captures',()=>{
  assert.equal(verifyLabBytes19(pdfRun(Buffer.from([0,255,1])),pdfManifest).pass,true);
  assert.equal(verifyLabBytes19(pdfRun(Buffer.from([0,255,2])),pdfManifest).pass,false);
  assert.equal(verifyLabBytes19(pdfRun(Buffer.from([0,255])),pdfManifest).pass,false);
  const json=pdfRun(Buffer.from([0,255,1]));json.cases[0].response.format='json';assert.equal(verifyLabBytes19(json,pdfManifest).pass,false);
  const fakeHash=pdfRun(Buffer.from([0,255,1]));fakeHash.cases[0].response.body.sha256='fake';assert.equal(verifyLabBytes19(fakeHash,pdfManifest).pass,false);
});
test('controlled PDF paths reject traversal/nonpositive IDs and define only six fixture files',()=>{
  const aliases={...labPdfIDs,lReq_page_0:100};assert.equal(managedLabFiles19(aliases).length,6);
  for(const n of [-1,NaN,Infinity,'../x'])assert.throws(()=>managedLabFiles19({...aliases,lPdfUnknown:n}));
});
test('controlled synthetic upload isolation restores preexisting bytes and removes only newly created files',()=>{
  const a=Object.fromEntries(['lPdfRole','lPdfUnknown','lPdfEmpty','lPdfBinary','lReq_page_0','lPdfMissing'].map((key,i)=>[key,2140099101+i]));
  const files=managedLabFiles19(a);for(const x of files)assert.equal(fs.existsSync(x.file),false,'Test path already exists; refusing to overwrite');
  fs.mkdirSync(path.dirname(files[0].file),{recursive:true});const before=Buffer.from([0,255,1,2,3]);fs.writeFileSync(files[0].file,before);
  let restore;
  try{restore=isolateLabFiles19('java',a);assert.equal(fs.existsSync(files[0].file),false);fs.writeFileSync(files[0].file,'overwritten');fs.writeFileSync(files[1].file,'new test upload');restore();assert.deepStrictEqual(fs.readFileSync(files[0].file),before);assert.equal(fs.existsSync(files[1].file),false);}
  finally{if(restore)restore();if(fs.existsSync(files[0].file))fs.unlinkSync(files[0].file);}
});

test('Lab expected PDF gate rejects identically corrupt header captures',()=>{
 for(const [k,v]of [['content-type','application/octet-stream'],['content-disposition','attachment; filename="wrong.pdf"']]){const r=pdfRun(Buffer.from([0,255,1]));r.cases[0].response.headers[k]=v;assert.equal(verifyLabBytes19(r,pdfManifest).pass,false);}
});
