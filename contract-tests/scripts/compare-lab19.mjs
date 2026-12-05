import path from 'node:path';
import assert from 'node:assert/strict';
import {root,baseline,readJson,writeJson} from './common.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenarioLab19} from '../fixtures/lab19.mjs';
import {compareRuns,normalize} from './snapshot.mjs';
import {projectValue} from './volatile.mjs';
import {isMissingRoute19} from './compare-medical-record19.mjs';
const fields={lab_test_request_id:['labTestRequestId'],lab_test_result_id:['labTestResultId'],lab_test_id:['labTestId'],med_record_id:['medRecordId','medicalRecordId'],patient_id:['patientId'],doctor_id:['doctorId']};
const at=(o,p)=>p.split('.').reduce((v,k)=>v?.[k],o);
const idNumber=v=>{if(!v||typeof v.$number!=='string')throw new Error('Bound Lab ID must be JSON number');const n=Number(v.$number);if(!Number.isSafeInteger(n)||n<=0)throw new Error('Invalid bound Lab ID');return n;};
export function prepareLabReport19(input,manifest){
  const report=structuredClone(input),specs=manifest.cases.filter(c=>report.metadata.expectedCaseIds.includes(c.id)),pools={},codes=new Map();
  const pool=(pk,alias)=>{for(const key of fields[pk]??[])(pools[key]??=[]).push(alias);};
  for(const row of [...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioLab19()])if(row.pk)pool(row.pk,row.alias);
  for(const c of specs.filter(c=>c.save)){
    pool(c.save.pk,c.save.alias);const r=report.cases.find(x=>x.id===c.id)?.response;
    if(r?.status===c.expectedStatus&&r.format==='json'){
      const id=idNumber(at(r.body,c.save.path));report.aliases[c.save.alias]=id;
      if(c.save.pk==='lab_test_request_id'){assert.match(r.body.data.requestCode,/^LTR-[0-9A-F]{8}$/);codes.set(id,{alias:c.save.alias,value:r.body.data.requestCode});}
    }
  }
  const policy={baselineCommit:baseline.commit,cases:{}},context={aliases:report.aliases,nowSeconds:Date.parse(report.metadata.finishedAt)/1000};
  for(const item of report.cases){
    const spec=specs.find(c=>c.id===item.id),r=item.response;if(!spec)throw new Error('Unlisted Lab capture');policy.cases[item.id]=[];
    if(r.format==='text'&&spec.expectedText?.includes('{{')){const expected=spec.expectedText.replace(/{{(\w+)}}/g,(_,key)=>String(report.aliases[key]));if(r.body===expected){r.body=spec.expectedText;r.rawTextBase64=Buffer.from(spec.expectedText).toString('base64');}}
    if(r.status<200||r.status>=300)continue;
    if(spec.pdf){policy.cases[item.id].push({path:'/headers/content-disposition',kind:'fixtureFilename',aliases:[spec.pdf.requestAlias]});continue;}
    if(r.format!=='json')continue;
    const visit=(node,pointer)=>{
      if(!node||typeof node!=='object'||node.$number)return;
      if(Object.hasOwn(node,'labTestRequestId')&&Object.hasOwn(node,'requestCode')){
        const binding=codes.get(idNumber(node.labTestRequestId));
        if(binding){assert.equal(typeof node.requestCode,'string','Generated Lab code must remain a string');assert.equal(node.requestCode,binding.value,'Generated code changed between create/read');node.requestCode={$generated:{kind:'labRequestCode',binding:binding.alias}};}
      }
      for(const [key,value]of Object.entries(node)){if(pools[key]&&value!==null)policy.cases[item.id].push({path:`${pointer}/${key}`,kind:'fixtureId',aliases:pools[key]});else visit(value,`${pointer}/${key}`);}
    };visit(r.body,'/body');
    for(const pointer of spec.volatile){const parts=pointer.split('.'),key=parts.pop();let node=r.body;for(const p of parts){if(!node)throw new Error('Missing Lab volatile path');node=node[p];}if(!node||!Object.hasOwn(node,key))throw new Error('Missing Lab timestamp');if(node[key]!==null)node[key]=projectValue(node[key],{kind:'timestampNow',clockSkewSeconds:350},context);}
  }
  return {report,policy};
}
export function compareLab19(suite){
  if(!['lab-request-result','lab-pdf'].includes(suite))throw new Error('Invalid Lab suite');
  const manifest=readJson(path.join(root,'lab-cases19.json')),j=prepareLabReport19(readJson(path.join(root,'reports',`java-${suite}.json`)),manifest),p=prepareLabReport19(readJson(path.join(root,'reports',`local-${suite}.json`)),manifest);
  const result=compareRuns(j.report,p.report,j.policy),rawPHP=readJson(path.join(root,'reports',`local-${suite}.json`));
  const diff=(a,b,pre='')=>{if(JSON.stringify(a)===JSON.stringify(b))return [];if(!a||!b||typeof a!=='object'||typeof b!=='object')return [pre||'/'];return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>diff(a[k],b[k],`${pre}/${k}`));};
  for(const d of result.differences){
    const a=j.report.cases.find(x=>x.id===d.id)?.response,b=p.report.cases.find(x=>x.id===d.id)?.response;if(!a||!b)continue;
    d.statusDifference=a.status!==b.status;d.headerDifferences=diff(a.headers,b.headers,'/headers');
    try{const x=normalize(a,j.policy.cases[d.id]??[],j.report.aliases),y=normalize(b,j.policy.cases[d.id]??[],p.report.aliases);d.payloadDifferences=diff({body:x.body,numbers:x.numbers,raw:x.rawTextBase64,format:x.format},{body:y.body,numbers:y.numbers,raw:y.rawTextBase64,format:y.format});d.headerOnly=!d.statusDifference&&d.payloadDifferences.length===0;}catch(e){d.headerOnly=false;d.payloadDifferences=['/normalization'];d.normalizationError=e.message;}
    d.pendingImplementation=isMissingRoute19(rawPHP.cases.find(x=>x.id===d.id)?.response??{});
  }
  result.headerOnlyMismatches=result.differences.filter(d=>d.headerOnly).length;result.pendingImplementationCases=result.differences.filter(d=>d.pendingImplementation).length;
  result.statePassed=Object.fromEntries(['java','local'].map(target=>[target,readJson(path.join(root,'reports',`${target}-${suite}-state19.json`)).pass]));
  result.pass&&=result.statePassed.java&&result.statePassed.local;
  writeJson(path.join(root,'reports',`comparison19-${suite}.json`),result);
  console.log(`${suite}: ${result.compared} compared, ${result.differences.length} strict mismatches, ${result.pendingImplementationCases} pending routes. ${result.pass?'PASS':'FAIL'}`);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','compare-lab19.mjs')){try{if(!compareLab19(process.argv[2]).pass)process.exitCode=1;}catch(e){console.error(`Lab compare: ${e.message}`);process.exitCode=1;}}
