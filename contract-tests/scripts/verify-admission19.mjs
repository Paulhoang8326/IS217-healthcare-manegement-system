import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,readJson,writeJson,safeError} from './common.mjs';
import {prepare,connect} from './fixtures.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenarioAdmission19,admissionStates,admissionScenarios,admissionTransitionAllowed19} from '../fixtures/admission19.mjs';
export async function verifyAdmission19(target){
  const db=await connect(target,prepare()),state=readJson(path.join(runtime,`${target}.fixture-state.json`)),a=state.aliases,http=readJson(path.join(root,'reports',`${target}-admission.json`)),checks=[];
  assert.deepStrictEqual(http.aliases,a,'Admission DB readback must match the seeded HTTP run');
  async function check(name,sql,binds,expected){
    try{let n=0;const result=await db.query(sql.replaceAll('?',()=>target==='java'?`:${++n}`:'?'),binds),records=target==='java'?result.rows:result.map(row=>Object.values(row));
      const actual=await Promise.all(records.map(row=>Promise.all(row.map(async v=>{if(v&&typeof v.getData==='function')v=await v.getData();return v===null?null:typeof v==='number'?v:String(v);} ))));
      assert.deepStrictEqual(actual,expected);checks.push({name,expected,actual,pass:true});
    }catch(e){checks.push({name,expected,error:safeError(e),details:e.code==='ERR_ASSERTION'?e.message:'DB readback query failed',pass:false});}
  }
  const date=col=>target==='java'?`TO_CHAR(${col},'YYYY-MM-DD')`:`DATE_FORMAT(${col},'%Y-%m-%d')`;
  const stamp=col=>target==='java'?`TO_CHAR(${col},'YYYY-MM-DD"T"HH24:MI:SS')`:`DATE_FORMAT(${col},'%Y-%m-%dT%H:%i:%s')`;
  const admissionSql=`SELECT ar.status,ar.total_price,${date('ar.discharge_date')},b.status FROM admission_request ar JOIN bed b ON b.bed_id = ar.bed_id WHERE ar.admission_id = ?`;
  const createdId=alias=>{const spec=readJson(path.join(root,'admission-cases19.json')).cases.find(c=>c.save?.alias===alias),r=http.cases.find(c=>c.id===spec?.id)?.response;return r?.status===spec?.expectedStatus&&r.format==='json'?Number(r.body[spec.save.path]?.$number):null;};
  const createdRecordDate=alias=>{const spec=readJson(path.join(root,'admission-cases19.json')).cases.find(c=>c.save?.alias===alias);return http.cases.find(c=>c.id===spec?.id)?.response?.body?.recordDate?.slice(0,19)??null;};
  try{
    if(target==='java')await check('Baseline vital timestamp column is Oracle DATE',"SELECT DATA_TYPE FROM USER_TAB_COLUMNS WHERE TABLE_NAME = 'ADMISSION_RECORD' AND COLUMN_NAME = 'RECORD_DATE'",[],[['DATE']]);
    const allRows=[...scenario('<bcrypt>'),...scenarioAdmission19()];
    for(const [table,added]of [['admission_request',4],['admission_record',3]])await check(`${table}: only successful creates persist; failed writes roll back`,`SELECT COUNT(*) FROM ${table}`,[],[[allRows.filter(r=>r.table===table).length+added]]);
    await check('all rejected creates leave rollback MR without admission','SELECT COUNT(*) FROM admission_request WHERE med_record_id = ?',[a.aMR_rollback],[[0]]);
    await check('rejected create does not occupy available bed','SELECT status,price FROM bed WHERE bed_id = ?',[a.aBed_rollback],[['AVAILABLE',1250.5]]);
    for(const from of admissionStates)for(const to of admissionStates){
      const status=admissionTransitionAllowed19(from,to)?to:from;
      await check(`transition ${from} -> ${to}: persisted state/amount/date/bed`,admissionSql,[a[`aReq_transition_${from}_${to}`]],[[status,status==='DISCHARGED'?2501:null,status==='DISCHARGED'?'2028-03-01':null,status==='ADMITTED'?'OCCUPIED':'AVAILABLE']]);
    }
    for(const [key,status,price,discharge,bed]of [
      ['flow','DISCHARGED',4000.5,'2028-03-01','AVAILABLE'],['shared','PENDING',null,null,'AVAILABLE'],
      ['provided','DISCHARGED',2501,'2028-03-01','AVAILABLE'],['zero','DISCHARGED',0,'2020-01-02','AVAILABLE'],
    ]){
      await check(`${key}: created request final state/current-price amount/date/bed`,`SELECT ar.status,ar.total_price,${date('ar.discharge_date')},b.status FROM admission_request ar JOIN bed b ON b.bed_id = ar.bed_id WHERE ar.med_record_id = ?`,[a[`aMR_${key}`]],[[status,price,discharge,bed]]);
      await check(`${key}: at most one request per MR despite duplicate/guard calls`,'SELECT COUNT(*) FROM admission_request WHERE med_record_id = ?',[a[`aMR_${key}`]],[[1]]);
    }
    await check('flow admits mismatched patient with null conclusion; MR/APT stay completed/version0','SELECT ar.patient_id,mr.patient_id,mr.conclusion_type,mr.status,mr.version_number,ap.status,ap.version_number FROM admission_request ar JOIN medical_record mr ON mr.med_record_id = ar.med_record_id JOIN appointment ap ON ap.appointment_id = mr.appointment_id WHERE ar.med_record_id = ?',[a.aMR_flow],[[a.patient,a.aPatientOther,null,'COMPLETED',0,'COMPLETED',0]]);
    await check('future admission date accepted on shared PENDING request',`SELECT ${date('admission_date')} FROM admission_request WHERE med_record_id = ?`,[a.aMR_shared],[['2032-01-15']]);
    await check('changed current bed price persists; no admission price snapshot is used','SELECT status,price FROM bed WHERE bed_id = ?',[a.aBed_flow],[['AVAILABLE',2000.25]]);
    for(const [key,status,bed]of [['cancelOccupied','CANCELLED','AVAILABLE'],['cancelMaintenance','CANCELLED','MAINTENANCE'],['busyOccupied','PENDING','OCCUPIED'],['busyMaintenance','PENDING','MAINTENANCE'],['dischargeGuards','ADMITTED','OCCUPIED']])await check(`${key}: bed guard/cancel/invalid discharge atomicity`,admissionSql,[a[`aReq_${key}`]],[[status,null,null,bed]]);
    await check('one-day charge excludes extra admission/discharge day',admissionSql,[a.aReq_oneDay],[['DISCHARGED',1250.5,'2028-02-29','AVAILABLE']]);
    for(const status of admissionStates){
      const closed=status==='DISCHARGED';
      await check(`vital edit state ${status}: source fields/date preserved`, `SELECT blood_pressure,heart_rate,temperature,${stamp('record_date')} FROM admission_record WHERE admission_record_id = ?`,[a[`aVitals_vitals_${status}`]],[[closed?'120/80':'unstructured',closed?70:-10,closed?36.75:-2.75,'2026-11-03T10:00:00']]);
      await check(`vital create gate ${status}: no partial insert`,'SELECT COUNT(*) FROM admission_record WHERE admission_id = ?',[a[`aReq_vitals_${status}`]],[[status==='ADMITTED'?3:1]]);
    }
    for(const [alias,bp,hr,temp]of [['aCreatedNurseVitals','  arbitrary  ',88,37.25],['aCreatedDoctorVitals','not a pattern',-1,-1.25],['aFlowVitals',' 120/80 ',72,36.75]])await check(`${alias}: live create/edit content and immutable creation date`,`SELECT blood_pressure,heart_rate,temperature,${stamp('record_date')} FROM admission_record WHERE admission_record_id = ?`,[createdId(alias)??-1],[[bp,hr,temp,createdRecordDate(alias)]]);
    for(const table of ['medical_record','appointment','payment_record','payment_transaction'])await check(`Admission has no extra ${table} creation`,`SELECT COUNT(*) FROM ${table}`,[],[[allRows.filter(r=>r.table===table).length]]);
    for(const table of ['medical_record','appointment'])await check(`Admission does not alter existing ${table} versions`,`SELECT COUNT(*) FROM ${table} WHERE version_number <> 0`,[],[[0]]);
    await check('all extension MRs remain COMPLETED version0','SELECT COUNT(*) FROM medical_record WHERE patient_id = ? AND status = ? AND version_number = 0',[a.aPatientOther,'COMPLETED'],[[admissionScenarios.length]]);
  }finally{await db.close();}
  const result={target,suite:'admission',source:'live-database-readback',checkedAt:new Date().toISOString(),collectionHash:http.metadata.collectionHash,manifestHash:http.metadata.manifestHash,checks,passed:checks.filter(c=>c.pass).length,total:checks.length,pass:checks.every(c=>c.pass)};
  writeJson(path.join(root,'reports',`${target}-admission-db19.json`),result);console.log(`${target}/admission: ${result.passed}/${result.total} DB checks pass.`);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','verify-admission19.mjs')){try{if(!(await verifyAdmission19(process.argv[2])).pass)process.exitCode=1;}catch(e){console.error(`Admission verify: ${safeError(e)}`);process.exitCode=1;}}
