import path from 'node:path';
import assert from 'node:assert/strict';
import {root,baseline,readJson,writeJson} from './common.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {compareRuns,normalize} from './snapshot.mjs';
import {projectValue} from './volatile.mjs';
const fields={med_record_id:['medicalRecordId','medRecordId'],appointment_id:['appointmentId'],doctor_id:['doctorId'],patient_id:['patientId'],doctor_schedule_id:['doctorScheduleId'],lab_test_request_id:['labTestRequestId'],med_ser_req_id:['medServiceRequestId'],lab_test_result_id:['labTestResultId'],med_service_result_id:['medServiceResultId'],payment_record_id:['paymentRecordId'],transaction_id:['transactionId'],account_id:['accountId','confirmedByAccountId'],lab_test_id:['labTestId'],med_service_id:['medServiceId']};
const at=(object,pointer)=>pointer.split('.').reduce((v,k)=>v?.[k],object);
function numericID(value){if(!value||typeof value.$number!=='string')throw new Error('Bound identifier must remain JSON number');const n=Number(value.$number);if(!Number.isSafeInteger(n)||n<=0)throw new Error('Unsafe bound identifier');return n;}
export function isMissingRoute19(response) {
  const message=response.format==='json'?response.body?.message:response.body;
  return response.status===404&&typeof message==='string'&&/^The route api\/(?:medical-records|lab-test-requests|medical-service-requests|payment-records|lab-test-results)(?:\/|\s)[\s\S]*could not be found\.$/.test(message);
}
export function prepareMedical19(input,manifest) {
  const report=structuredClone(input),specs=manifest.cases.filter(c=>input.metadata.expectedCaseIds.includes(c.id)),pools={};
  const addPool=(pk,alias)=>{for(const field of fields[pk]??[])(pools[field]??=[]).push(alias);};
  for(const r of [...scenario('<bcrypt>'),...scenarioMedical19()])if(r.pk)addPool(r.pk,r.alias);
  for(const s of specs)for(const binding of [...(s.save?[s.save]:[]),...s.bindings??[]]) {
    addPool(binding.pk,binding.alias);
    const response=report.cases.find(c=>c.id===s.id)?.response;
    if(response?.status===s.expectedStatus&&response.format==='json')report.aliases[binding.alias]=numericID(at(response.body,binding.path));
  }
  const policy={baselineCommit:baseline.commit,cases:{}},context={aliases:report.aliases,nowSeconds:Date.parse(report.metadata.finishedAt)/1000,bindings:new Map()};
  for(const item of report.cases) {
    const spec=specs.find(s=>s.id===item.id),r=item.response;if(!spec)throw new Error('Case missing from MedicalRecord manifest');
    policy.cases[item.id]=[];
    if(r.format==='text'&&spec.expectedText?.includes('{{')) {
      const expanded=spec.expectedText.replace(/{{(\w+)}}/g,(_,key)=>String(report.aliases[key]));
      if(r.body===expanded){r.body=spec.expectedText;r.rawTextBase64=Buffer.from(spec.expectedText).toString('base64');}
    }
    if(r.status<200||r.status>=300||r.format!=='json')continue;
    const visit=(node,pointer)=>{
      if(!node||typeof node!=='object'||node.$number)return;
      for(const [key,value]of Object.entries(node)) {
        if(pools[key]&&value!==null)policy.cases[item.id].push({path:`${pointer}/${key}`,kind:'fixtureId',aliases:pools[key]});
        else visit(value,`${pointer}/${key}`);
      }
    };visit(r.body,'/body');
    // Exact, caller-specific generated codes, not a blanket string normalizer.
    if(spec.save?.pk==='lab_test_request_id') {
      const node=r.body.data;assert.match(node.requestCode,/^LTR-[0-9A-F]{8}$/);
      node.requestCode={$generated:{kind:'labRequestCode',binding:spec.save.alias}};
    }
    if(spec.save?.pk==='med_ser_req_id') {
      const node=r.body.data;assert.match(node.requestCode,/^[0-9A-F]{8}-[0-9A-F]$/);
      node.requestCode={$generated:{kind:'serviceRequestCode',binding:spec.save.alias}};
    }
    if(spec.id==='MR19-SVC-cash-pay-after-billing')r.body.requestCode=projectValue(r.body.requestCode,{kind:'requestCode',prefix:'MR',alias:'mMR_billingZero'},context);
    for(const pointer of spec.volatile) {
      const segments=pointer.split('.'),key=segments.pop();let node=r.body;
      for(const segment of segments){if(node===null||node===undefined)throw new Error('Missing volatile path');node=node[segment];}
      if(!node||!Object.hasOwn(node,key))throw new Error('Missing volatile value');
      // Null remains semantically null, and fractional width remains significant.
      if(node[key]!==null)node[key]=projectValue(node[key],{kind:'timestampNow',clockSkewSeconds:350},context);
    }
  }
  return {report,policy};
}
export function compareMedical19(suite) {
  if(!['medical-record','medical-record-services'].includes(suite))throw new Error('Invalid suite');
  const manifest=readJson(path.join(root,'medical-record-cases19.json'));
  const j=prepareMedical19(readJson(path.join(root,'reports',`java-${suite}.json`)),manifest),p=prepareMedical19(readJson(path.join(root,'reports',`local-${suite}.json`)),manifest);
  const result=compareRuns(j.report,p.report,j.policy);
  const diff=(a,b,prefix='')=>{
    if(JSON.stringify(a)===JSON.stringify(b))return [];
    if(!a||!b||typeof a!=='object'||typeof b!=='object')return [prefix||'/'];
    return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>diff(a[k],b[k],`${prefix}/${k}`));
  };
  const rawLocal=readJson(path.join(root,'reports',`local-${suite}.json`));
  for(const d of result.differences) {
    const a=j.report.cases.find(c=>c.id===d.id)?.response,b=p.report.cases.find(c=>c.id===d.id)?.response;if(!a||!b)continue;
    d.statusDifference=a.status!==b.status;d.headerDifferences=diff(a.headers,b.headers,'/headers');
    try {const x=normalize(a,j.policy.cases[d.id]??[],j.report.aliases),y=normalize(b,j.policy.cases[d.id]??[],p.report.aliases);d.payloadDifferences=diff({body:x.body,numbers:x.numbers,raw:x.rawTextBase64,format:x.format},{body:y.body,numbers:y.numbers,raw:y.rawTextBase64,format:y.format});d.headerOnly=!d.statusDifference&&d.payloadDifferences.length===0;}catch(e){d.headerOnly=false;d.payloadDifferences=['/normalization'];d.normalizationError=e.message;}
    d.pendingImplementation=isMissingRoute19(rawLocal.cases.find(c=>c.id===d.id)?.response??{});
  }
  result.headerOnlyMismatches=result.differences.filter(d=>d.headerOnly).length;result.pendingImplementationCases=result.differences.filter(d=>d.pendingImplementation).length;
  result.databasePassed=Object.fromEntries(['java','local'].map(t=>[t,readJson(path.join(root,'reports',`${t}-${suite}-db19.json`)).pass]));
  result.pass&&=result.databasePassed.java&&result.databasePassed.local;
  writeJson(path.join(root,'reports',`comparison19-${suite}.json`),result);
  console.log(`${suite}: ${result.compared} compared, ${result.differences.length} mismatches, ${result.pendingImplementationCases} pending implementation. ${result.pass?'PASS':'FAIL'}`);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','compare-medical-record19.mjs')){try{if(!compareMedical19(process.argv[2]).pass)process.exitCode=1;}catch(e){console.error(`MR comparison failed: ${e.message}`);process.exitCode=1;}}
