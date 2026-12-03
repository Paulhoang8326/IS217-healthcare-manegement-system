import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {root,runtime,readJson,writeJson,hash,safeError} from './common.mjs';
import {prepare,connect} from './fixtures.mjs';
import {scenario} from '../fixtures/scenario.mjs';
import {scenarioMedical19} from '../fixtures/medical-record19.mjs';
import {scenarioLab19} from '../fixtures/lab19.mjs';
export function verifyLabBytes19(report,manifest){
  const checks=[];
  for(const c of manifest.cases.filter(c=>c.suite===report.metadata.suite||report.metadata.expectedCaseIds.includes(c.id))){
    if(!c.pdf)continue;
    const r=report.cases.find(x=>x.id===c.id)?.response;
    let bytes=null;try{if(r?.format==='binary')bytes=Buffer.from(r.body.base64,'base64');}catch{}
    const filename=`attachment; filename="lab_${report.aliases[c.pdf.requestAlias]}.pdf"`;
    checks.push({id:c.id,expectedBytes:c.pdf.bytes,expectedSha256:c.pdf.sha256,expectedFilename:filename,actualStatus:r?.status,actualFormat:r?.format,actualBytes:bytes?.length??null,actualSha256:bytes?hash(bytes):null,
      pass:r?.status===200&&r.format==='binary'&&r.headers?.['content-type']==='application/pdf'&&r.headers?.['content-disposition']===filename&&bytes!==null&&bytes.length===c.pdf.bytes&&hash(bytes)===c.pdf.sha256&&r.body.bytes===bytes.length&&r.body.sha256===hash(bytes)});
  }
  return {source:'real-http-response-bytes-and-headers',checks,passed:checks.filter(c=>c.pass).length,total:checks.length,pass:checks.every(c=>c.pass)};
}
export async function verifyLab19(target,suite){
  const db=await connect(target,prepare()),state=readJson(path.join(runtime,`${target}.fixture-state.json`)),a=state.aliases,checks=[];
  const http=readJson(path.join(root,'reports',`${target}-${suite}.json`));
  assert.deepStrictEqual(http.aliases,a,'DB readback must belong to the same seeded HTTP run');
  async function check(name,sql,binds,expected){try{let n=0;const r=await db.query(sql.replaceAll('?',()=>target==='java'?`:${++n}`:'?'),binds),records=target==='java'?r.rows:r.map(r=>Object.values(r));
    const actual=await Promise.all(records.map(r=>Promise.all(r.map(async v=>{if(v&&typeof v.getData==='function')v=await v.getData();return v===null?null:typeof v==='number'?v:String(v);} ))));assert.deepStrictEqual(actual,expected);checks.push({name,expected,actual,pass:true});
  }catch(e){checks.push({name,expected,error:safeError(e),details:e.code==='ERR_ASSERTION'?e.message:'DB readback query failed',pass:false});}}
  try{
    if(suite==='lab-pdf'){
      const rows=[...scenario('<bcrypt>'),...scenarioMedical19(),...scenarioLab19()];
      for(const table of ['lab_test_request','lab_test_result','lab_test_request_item','medical_record','payment_record'])await check(`PDF endpoints never mutate ${table}`,`SELECT COUNT(*) FROM ${table}`,[],[[rows.filter(r=>r.table===table).length]]);
      await check('upload for nonexistent request does not create a DB record','SELECT COUNT(*) FROM lab_test_request WHERE lab_test_request_id = ?',[a.lPdfUnknown],[[0]]);
    }else{
      await check('inactive/zero/decimal request snapshots create exactly one request with billing sync','SELECT lr.total_price,lr.status,lr.payment_status,mr.total_price,mr.version_number,pr.total_price,pr.payment_status FROM lab_test_request lr JOIN medical_record mr ON mr.med_record_id = lr.med_record_id JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE lr.med_record_id = ?',[a.lMR_create],[[1263,'NOT_COLLECTED','UNPAID',1263,1,1263,'UNPAID']]);
      for(const [alias,price]of [['lLabInactive',12.5],['lLabZero',0],['lLabSecond',1250.5]])await check(`snapshot ${alias}`,'SELECT li.snapshot_price FROM lab_test_request_item li JOIN lab_test_request lr ON lr.lab_test_request_id = li.lab_test_request_id WHERE lr.med_record_id = ? AND li.lab_test_id = ?',[a.lMR_create,a[alias]],[[price]]);
      await check('failed item/duplicate/note writes leave no request rows','SELECT COUNT(*) FROM lab_test_request WHERE med_record_id = ?',[a.lMR_rollback],[[0]]);
      await check('nested create failure retains MR/invoice total/version','SELECT mr.total_price,mr.version_number,pr.total_price FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.lMR_rollback],[[0,0,0]]);
      await check('no partial composite-key items escape rollback','SELECT COUNT(*) FROM lab_test_request_item li LEFT JOIN lab_test_request lr ON lr.lab_test_request_id = li.lab_test_request_id WHERE lr.lab_test_request_id IS NULL',[],[[0]]);
      await check('result/status workflow with pending service retains MR/appointment/version','SELECT lr.status,mr.status,mr.version_number,ap.status,ap.version_number,pr.payment_status,pr.total_price FROM lab_test_request lr JOIN medical_record mr ON mr.med_record_id = lr.med_record_id JOIN appointment ap ON ap.appointment_id = mr.appointment_id JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE lr.lab_test_request_id = ?',[a.lReq_flow_0],[['RESULT_AVAILABLE','IN_PROGRESS',0,'IN_PROGRESS',0,'PAID',50000]]);
      await check('duplicate result does not create a second row','SELECT COUNT(*) FROM lab_test_result WHERE lab_test_request_id = ?',[a.lReq_flow_0],[[1]]);
      await check('allowed result update persists full unclipped content','SELECT result_data FROM lab_test_result WHERE lab_test_request_id = ?',[a.lReq_flow_0],[['R'.repeat(1100)]]);
      await check('existing duplicate fixture result remains intact','SELECT result_data FROM lab_test_result WHERE lab_test_request_id = ?',[a.lReq_duplicate_0],[['Synthetic existing lab result']]);
      await check('result auto-completion updates MR and appointment versions atomically','SELECT lr.status,mr.status,mr.version_number,ap.status,ap.version_number FROM lab_test_request lr JOIN medical_record mr ON mr.med_record_id = lr.med_record_id JOIN appointment ap ON ap.appointment_id = mr.appointment_id WHERE lr.lab_test_request_id = ?',[a.lReq_auto_0],[['RESULT_AVAILABLE','COMPLETED',1,'COMPLETED',1]]);
      await check('edit/replay after auto-completion cannot overwrite result or insert duplicate','SELECT result_data FROM lab_test_result WHERE lab_test_request_id = ?',[a.lReq_auto_0],[['Auto completed result']]);
      await check('missing-result query is read-only','SELECT COUNT(*) FROM lab_test_result WHERE lab_test_request_id = ?',[a.lReq_missingResult_0],[[0]]);
      for(const key of ['Draft','Unpaid','Partial','Missing','Completed','Locked'])await check(`rejected workflow ${key} retains request state`,'SELECT status FROM lab_test_request WHERE lab_test_request_id = ?',[a[`mReq_status${key}_lab`]],[['NOT_COLLECTED']]);
      await check('missing invoice is not invented by rejected update','SELECT COUNT(*) FROM payment_record WHERE med_record_id = ?',[a.mMR_statusMissing],[[0]]);
      await check('page fixture still has all six paid/unpaid states','SELECT COUNT(*) FROM lab_test_request WHERE med_record_id = ?',[a.lMR_page],[[6]]);
      await check('old snapshot total remains independent of current catalog price','SELECT total_price FROM lab_test_request WHERE lab_test_request_id = ?',[a.lReq_snapshot_0],[[11005.25]]);
      for(const key of ['editUnpaid','editPartial','editMissing','editLocked'])await check(`blocked result update preserves content: ${key}`,'SELECT result_data FROM lab_test_result WHERE lab_test_request_id = ?',[a[`lReq_${key}_0`]],[['Synthetic existing lab result']]);
    }
  }finally{await db.close();}
  const pdf=verifyLabBytes19(http,readJson(path.join(root,'lab-cases19.json')));
  const r={target,suite,source:'live-database-and-http-bytes',checkedAt:new Date().toISOString(),collectionHash:http.metadata.collectionHash,manifestHash:http.metadata.manifestHash,checks,passed:checks.filter(x=>x.pass).length,total:checks.length,databasePassed:checks.every(x=>x.pass),pdf,pass:checks.every(x=>x.pass)&&pdf.pass};
  writeJson(path.join(root,'reports',`${target}-${suite}-state19.json`),r);console.log(`${target}/${suite}: ${r.passed}/${r.total} DB checks; ${pdf.passed}/${pdf.total} byte checks pass.`);return r;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','verify-lab19.mjs')){try{if(!(await verifyLab19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(e){console.error(`Lab verify: ${safeError(e)}`);process.exitCode=1;}}
