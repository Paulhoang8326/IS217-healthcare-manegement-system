import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,readJson,writeJson,hash,safeError} from './common.mjs';
import {prepare,connect} from './fixtures.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenarioService19} from '../fixtures/service19.mjs';
export function verifyServiceBytes19(report,manifest){
  const checks=[];
  for(const c of manifest.cases.filter(c=>report.metadata.expectedCaseIds.includes(c.id)&&c.pdf)){
    const r=report.cases.find(x=>x.id===c.id)?.response;let bytes=null;try{if(r?.format==='binary')bytes=Buffer.from(r.body.base64,'base64');}catch{}
    const filename=`attachment; filename="service_${report.aliases[c.pdf.requestAlias]}.pdf"`;
    checks.push({id:c.id,expectedBytes:c.pdf.bytes,expectedSha256:c.pdf.sha256,expectedFilename:filename,actualStatus:r?.status,actualFormat:r?.format,actualBytes:bytes?.length??null,actualSha256:bytes?hash(bytes):null,
      pass:r?.status===200&&r.format==='binary'&&r.headers['content-type']==='application/pdf'&&r.headers['content-disposition']===filename&&bytes!==null&&bytes.length===c.pdf.bytes&&hash(bytes)===c.pdf.sha256&&r.body.bytes===bytes.length&&r.body.sha256===hash(bytes)});
  }return {source:'real-http-response-bytes-and-headers',checks,passed:checks.filter(c=>c.pass).length,total:checks.length,pass:checks.every(c=>c.pass)};
}
export async function verifyService19(target,suite){
  const db=await connect(target,prepare()),state=readJson(path.join(runtime,`${target}.fixture-state.json`)),a=state.aliases,checks=[],http=readJson(path.join(root,'reports',`${target}-${suite}.json`));
  assert.deepStrictEqual(http.aliases,a,'Service DB readback must match the seeded HTTP run');
  async function check(name,sql,binds,expected){try{let n=0;const r=await db.query(sql.replaceAll('?',()=>target==='java'?`:${++n}`:'?'),binds),records=target==='java'?r.rows:r.map(x=>Object.values(x));const actual=await Promise.all(records.map(r=>Promise.all(r.map(async v=>{if(v&&typeof v.getData==='function')v=await v.getData();return v===null?null:typeof v==='number'?v:String(v);} ))));assert.deepStrictEqual(actual,expected);checks.push({name,expected,actual,pass:true});}catch(e){checks.push({name,expected,error:safeError(e),details:e.code==='ERR_ASSERTION'?e.message:'DB readback query failed',pass:false});}}
  try{
    if(suite==='service-pdf'){
      const rows=[...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioService19()];
      for(const table of ['medical_service_request','medical_service_result','medical_service_request_item','medical_record','payment_record'])await check(`PDF endpoints do not mutate ${table}`,`SELECT COUNT(*) FROM ${table}`,[],[[rows.filter(r=>r.table===table).length]]);
      await check('nonexistent request PDF upload does not create DB record','SELECT COUNT(*) FROM medical_service_request WHERE med_ser_req_id = ?',[a.sPdfUnknown],[[0]]);
    }else{
      await check('active/zero/decimal snapshots, VND/null fields and billing total/version','SELECT sr.total_price,sr.status,sr.payment_status,sr.currency,sr.confirmed_at,sr.cancelled_at,mr.total_price,mr.version_number,pr.total_price,pr.payment_status FROM medical_service_request sr JOIN medical_record mr ON mr.med_record_id = sr.med_record_id JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE sr.med_record_id = ?',[a.sMR_create],[[21250.5,'NOT_COLLECTED','UNPAID','VND',null,null,21250.5,1,21250.5,'UNPAID']]);
      for(const [alias,price]of [['service',20000],['sServiceZero',0],['sServiceSecond',1250.5]])await check(`snapshot ${alias}`,'SELECT si.snapshot_price FROM medical_service_request_item si JOIN medical_service_request sr ON sr.med_ser_req_id = si.med_ser_req_id WHERE sr.med_record_id = ? AND si.med_service_id = ?',[a.sMR_create,a[alias]],[[price]]);
      await check('inactive/missing/duplicate/null/note failures roll back the initially saved request','SELECT COUNT(*) FROM medical_service_request WHERE med_record_id = ?',[a.sMR_rollback],[[0]]);
      await check('rejected create leaves MR/invoice totals and version untouched','SELECT mr.total_price,mr.version_number,pr.total_price FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.sMR_rollback],[[0,0,0]]);
      await check('no orphan composite items after rollback','SELECT COUNT(*) FROM medical_service_request_item si LEFT JOIN medical_service_request sr ON sr.med_ser_req_id = si.med_ser_req_id WHERE sr.med_ser_req_id IS NULL',[],[[0]]);
      await check('pending Lab prevents result auto-completion; same-state status does not dirty MR','SELECT sr.status,mr.status,mr.version_number,ap.status,ap.version_number,pr.payment_status,pr.total_price FROM medical_service_request sr JOIN medical_record mr ON mr.med_record_id = sr.med_record_id JOIN appointment ap ON ap.appointment_id = mr.appointment_id JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE sr.med_ser_req_id = ?',[a.sReq_flow_0],[['RESULT_AVAILABLE','IN_PROGRESS',0,'IN_PROGRESS',0,'PAID',50000]]);
      await check('duplicate result 400 does not insert another result','SELECT COUNT(*) FROM medical_service_result WHERE med_ser_req_id = ?',[a.sReq_flow_0],[[1]]);
      await check('ADMIN and TECHNICIAN result edits retain full content','SELECT result_data FROM medical_service_result WHERE med_ser_req_id = ?',[a.sReq_flow_0],[['R'.repeat(1100)]]);
      await check('existing duplicate fixture result unchanged','SELECT result_data FROM medical_service_result WHERE med_ser_req_id = ?',[a.sReq_duplicate_0],[['Synthetic existing service result']]);
      await check('actual result caller completes MR and Appointment with versions','SELECT sr.status,mr.status,mr.version_number,ap.status,ap.version_number FROM medical_service_request sr JOIN medical_record mr ON mr.med_record_id = sr.med_record_id JOIN appointment ap ON ap.appointment_id = mr.appointment_id WHERE sr.med_ser_req_id = ?',[a.sReq_auto_0],[['RESULT_AVAILABLE','COMPLETED',1,'COMPLETED',1]]);
      await check('edit and replay after auto-completion cannot alter result','SELECT result_data FROM medical_service_result WHERE med_ser_req_id = ?',[a.sReq_auto_0],[['Auto completed result']]);
      await check('result-missing read is side-effect free','SELECT COUNT(*) FROM medical_service_result WHERE med_ser_req_id = ?',[a.sReq_missingResult_0],[[0]]);
      for(const key of ['Draft','Unpaid','Partial','Missing','Completed','Locked'])await check(`workflow rejects request mutation: ${key}`,'SELECT status FROM medical_service_request WHERE med_ser_req_id = ?',[a[`sReq_guard${key}_0`]],[['NOT_COLLECTED']]);
      await check('missing invoice is not recreated by rejected status update','SELECT COUNT(*) FROM payment_record WHERE med_record_id = ?',[a.sMR_guardMissing],[[0]]);
      await check('Page fixture keeps all six paid/unpaid combinations','SELECT COUNT(*) FROM medical_service_request WHERE med_record_id = ?',[a.sMR_page],[[6]]);
      await check('snapshot amount remains independent of catalog price','SELECT total_price FROM medical_service_request WHERE med_ser_req_id = ?',[a.sReq_snapshot_0],[[11005.25]]);
      for(const key of ['editDraft','editUnpaid','editPartial','editMissing','editLocked'])await check(`blocked result edit preserves old value: ${key}`,'SELECT result_data FROM medical_service_result WHERE med_ser_req_id = ?',[a[`sReq_${key}_0`]],[['Synthetic existing service result']]);
    }
  }finally{await db.close();}
  const pdf=verifyServiceBytes19(http,readJson(path.join(root,'service-cases19.json'))),r={target,suite,source:'live-database-and-http-bytes',checkedAt:new Date().toISOString(),collectionHash:http.metadata.collectionHash,manifestHash:http.metadata.manifestHash,checks,passed:checks.filter(c=>c.pass).length,total:checks.length,databasePassed:checks.every(c=>c.pass),pdf,pass:checks.every(c=>c.pass)&&pdf.pass};
  writeJson(path.join(root,'reports',`${target}-${suite}-state19.json`),r);console.log(`${target}/${suite}: ${r.passed}/${r.total} DB checks, ${pdf.passed}/${pdf.total} byte/header checks pass.`);return r;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','verify-service19.mjs')){try{if(!(await verifyService19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(e){console.error(`Service verify: ${safeError(e)}`);process.exitCode=1;}}
