import path from 'node:path';
import {root,readJson,writeJson,baseline} from './common.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenario19} from '../fixtures/scheduling-appointment.mjs';
import {compareRuns,normalize} from './snapshot.mjs';
import {projectValue} from './volatile.mjs';

const idFields={doctor_schedule_id:'doctorScheduleId',doctor_id:'doctorId',room_id:'roomId',branch_id:'branchId',specialty_id:'specialtyId',fee_id:'feeId',patient_id:'patientId',appointment_id:'appointmentId',med_record_id:'medicalRecordId',prescription_id:'prescriptionId'};
const number=value=>{if(!value||typeof value.$number!=='string')throw new Error('Generated ID must remain a JSON number');const n=Number(value.$number);if(!Number.isSafeInteger(n)||n<=0)throw new Error('Unsafe generated ID');return n;};
export function prepareComparison19(input,manifest) {
  const result=structuredClone(input),specs=manifest.cases.filter(c=>c.suite===input.metadata.suite||input.metadata.expectedCaseIds.includes(c.id));
  const pools={};
  for(const row of [...scenario('<bcrypt>'),...scenario19()])if(idFields[row.pk])(pools[idFields[row.pk]]??=[]).push(row.alias);
  const generated=new Map();
  for(const spec of specs.filter(c=>c.save)) {
    (pools[spec.save.field]??=[]).push(spec.save.alias);
    const response=result.cases.find(c=>c.id===spec.id)?.response;
    if(response?.status===spec.expectedStatus&&response.format==='json') {
      result.aliases[spec.save.alias]=number(response.body[spec.save.field]);
      if(spec.save.code){if(typeof response.body.appointmentCode!=='string')throw new Error('Generated appointment code missing');generated.set(response.body.appointmentCode,spec.save.alias);}
    }
  }
  const contexts={aliases:result.aliases,nowSeconds:Date.parse(result.metadata.finishedAt)/1000,bindings:new Map()};
  const rules={};
  for(const item of result.cases) {
    const spec=specs.find(c=>c.id===item.id),r=item.response;rules[item.id]=[];
    if(!spec)throw new Error('Captured case not in #19 manifest');
    // Only fixture ID interpolation in an EXACT expected error is aliased.
    // Other message bytes, charset and header differences are retained.
    if(spec.expectedText?.includes('{{')&&r.format==='text') {
      const expanded=spec.expectedText.replace(/{{(\w+)}}/g,(_,key)=>String(result.aliases[key]));
      if(r.body===expanded){r.body=spec.expectedText;r.rawTextBase64=Buffer.from(spec.expectedText).toString('base64');}
    }
    if(r.status<200||r.status>=300||r.format!=='json')continue;
    const nodes=Array.isArray(r.body)?r.body.map((b,i)=>[b,`/body/${i}`]):[[r.body,'/body']];
    for(const [body,pointer]of nodes) {
      if(!body||typeof body!=='object')continue;
      for(const [field,aliases]of Object.entries(pools))if(Object.hasOwn(body,field)&&body[field]!==null) {
        // Controller explicitly maps a missing cross-owner ID to numeric zero.
        if(body[field]?.$number==='0e0')continue;
        rules[item.id].push({path:`${pointer}/${field}`,kind:'fixtureId',aliases});
      }
      if(generated.has(body.appointmentCode))body.appointmentCode=projectValue(body.appointmentCode,{kind:'requestCode',prefix:'APT',length:8,binding:generated.get(body.appointmentCode)},contexts);
      if(typeof body.requestCode==='string'&&/^(MR|PR)-\d+$/.test(body.requestCode)) {
        const [prefix]=body.requestCode.split('-'),alias=prefix==='MR'?(spec.id.includes('dispatch-pay-')?'s19Record':'recordcompleted'):(spec.id.includes('dispatch-pay-')?'prescription1':'prescription0');
        body.requestCode=projectValue(body.requestCode,{kind:'requestCode',prefix,alias},contexts);
      }
    }
    // Volatile fields are enumerated per case. Preserve null and fractional precision.
    // Thirty-minute expiry relation is asserted against createdAt by the collection.
    for(const key of new Set([...spec.volatile,...(spec.volatile.length?['updatedAt']:[])])) {
      if(r.body[key]===null||r.body[key]===undefined)continue;
      r.body[key]=projectValue(r.body[key],{kind:'timestampNow',clockSkewSeconds:key==='paymentExpiresAt'?950:350},contexts);
    }
  }
  return {report:result,policy:{baselineCommit:baseline.commit,cases:rules}};
}
export function compare19(suite) {
  if(!['scheduling','appointment'].includes(suite))throw new Error('Invalid suite');
  const manifest=readJson(path.join(root,'scheduling-appointment-cases.json'));
  const j=prepareComparison19(readJson(path.join(root,'reports',`java-${suite}.json`)),manifest);
  const p=prepareComparison19(readJson(path.join(root,'reports',`local-${suite}.json`)),manifest);
  // Rules must be the union: an unported PHP endpoint is still compared as its actual response.
  const policy=j.policy;
  const result=compareRuns(j.report,p.report,policy);
  const different=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  const paths=(a,b,prefix='')=>{
    if(!different(a,b))return [];
    if(!a||!b||typeof a!=='object'||typeof b!=='object')return [prefix||'/'];
    return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(key=>paths(a[key],b[key],`${prefix}/${key}`));
  };
  for(const d of result.differences) {
    const left=j.report.cases.find(c=>c.id===d.id)?.response,right=p.report.cases.find(c=>c.id===d.id)?.response;
    if(!left||!right)continue;
    d.headerDifferences=paths(left.headers,right.headers,'/headers');
    d.statusDifference=left.status!==right.status;
    try {
      const a=normalize(left,policy.cases[d.id]??[],j.report.aliases),b=normalize(right,policy.cases[d.id]??[],p.report.aliases);
      d.payloadDifferences=paths({body:a.body,numbers:a.numbers,format:a.format,rawTextBase64:a.rawTextBase64},{body:b.body,numbers:b.numbers,format:b.format,rawTextBase64:b.rawTextBase64});
      d.headerOnly=!d.statusDifference&&d.payloadDifferences.length===0;
    } catch(error) {d.payloadDifferences=['/normalization'];d.normalizationError=error.message;d.headerOnly=false;}
  }
  result.headerOnlyMismatches=result.differences.filter(d=>d.headerOnly).length;
  result.payloadOrStatusMismatches=result.differences.length-result.headerOnlyMismatches;
  const states=Object.fromEntries(['java','local'].map(t=>[t,readJson(path.join(root,'reports',`${t}-${suite}-state19.json`)).pass]));
  result.databasePassed=states;result.pass&&=states.java&&states.local;
  writeJson(path.join(root,'reports',`comparison19-${suite}.json`),result);
  console.log(`#19 ${suite}: ${result.compared} cases, ${result.differences.length} strict mismatches; ${result.pass?'PASS':'FAIL'}.`);
  return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','compare19.mjs')) {
  try{if(!compare19(process.argv[2]).pass)process.exitCode=1;}catch(error){console.error(`Comparison19 failed: ${error.message}`);process.exitCode=1;}
}
