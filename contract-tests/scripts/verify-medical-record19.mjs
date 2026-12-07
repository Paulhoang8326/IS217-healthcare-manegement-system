import path from 'node:path';
import assert from 'node:assert/strict';
import {connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson,safeError} from './common.mjs';
export async function verifyMedical19(target,suite) {
  if(!['java','local'].includes(target)||!['medical-record','medical-record-services'].includes(suite))throw new Error('Invalid target/suite');
  const db=await connect(target,prepare()),a=readJson(path.join(runtime,`${target}.fixture-state.json`)).aliases,checks=[];
  const http=readJson(path.join(root,'reports',`${target}-${suite}.json`));
  assert.deepStrictEqual(http.aliases,a,'MedicalRecord DB evidence must belong to the exact seeded HTTP run');
  async function check(name,sql,binds,expected) {
    try {
      let n=0;const result=await db.query(sql.replaceAll('?',()=>target==='java'?`:${++n}`:'?'),binds);
      const rows=target==='java'?result.rows:result.map(r=>Object.values(r));
      const actual=await Promise.all(rows.map(r=>Promise.all(r.map(async v=>{if(v&&typeof v.getData==='function')v=await v.getData();return v===null?null:typeof v==='number'?v:String(v);} ))));
      assert.deepStrictEqual(actual,expected);checks.push({name,pass:true,expected,actual});
    }catch(error){checks.push({name,pass:false,expected,error:safeError(error),details:error.code==='ERR_ASSERTION'?error.message:'Readback query failed'});}
  }
  const mr=(name,key,status,version)=>check(name,'SELECT mr.status,mr.version_number,ap.status,ap.version_number FROM medical_record mr JOIN appointment ap ON ap.appointment_id = mr.appointment_id WHERE mr.med_record_id = ?',[a[`mMR_${key}`]],[[status,version,status==='COMPLETED'?'COMPLETED':'IN_PROGRESS',status==='COMPLETED'?1:0]]);
  try {
    if(suite==='medical-record') {
      for(const key of ['createDoctor','createAdmin']) {
        await check(`initialize creates one invoice, MR owner only: ${key}`,'SELECT mr.status,mr.total_price,mr.version_number,pr.total_price,pr.received_amount,pr.payment_status,pr.appointment_id,pr.prescription_id FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.appointment_id = ?',[a[`mApt_${key}`]],[['DRAFT',0,0,0,0,'UNPAID',null,null]]);
        await check(`duplicate create does not duplicate invoice: ${key}`,'SELECT COUNT(*) FROM payment_record pr JOIN medical_record mr ON mr.med_record_id = pr.med_record_id WHERE mr.appointment_id = ?',[a[`mApt_${key}`]],[[1]]);
        await check(`invoice requestCode tied to actual MR ID: ${key}`,'SELECT CASE WHEN pr.request_code = '+(target==='java'?"'MR-' || TO_CHAR(mr.med_record_id)":"CONCAT('MR-',mr.med_record_id)")+' THEN 1 ELSE 0 END FROM payment_record pr JOIN medical_record mr ON mr.med_record_id = pr.med_record_id WHERE mr.appointment_id = ?',[a[`mApt_${key}`]],[[1]]);
      }
      for(const key of ['createOther','createConfirmed'])await check(`rejected creation leaves no MR/invoice: ${key}`,'SELECT COUNT(*) FROM medical_record WHERE appointment_id = ?',[a[`mApt_${key}`]],[[0]]);
      await check('guarded update + stale replay + null no-op retain exact values and version','SELECT clinical_notes,treatment_plan,initial_diagnosis,status,version_number FROM medical_record WHERE med_record_id = ?',[a.mMR_updateNotes],[['Edited notes','Original plan','  Synthetic diagnosis  ','DRAFT',1]]);
      for(const key of ['updateDraftEmpty','updateProgressEmpty','autoNoInvoice'])await mr(`auto-complete updates MR and appointment @Version: ${key}`,key,'COMPLETED',2);
      await check('auto-complete ignores missing invoice, does not invent billing','SELECT COUNT(*) FROM payment_record WHERE med_record_id = ?',[a.mMR_autoNoInvoice],[[0]]);
      await check('completed stays editable; completeIfReady returns without changing completedAt or appointment','SELECT mr.status,mr.version_number,mr.clinical_conclusion,mr.conclusion_type,ap.version_number FROM medical_record mr JOIN appointment ap ON ap.appointment_id = mr.appointment_id WHERE mr.med_record_id = ?',[a.mMR_updateCompleted],[['COMPLETED',1,'Edited completed conclusion','ADMISSION_REQUIRED',0]]);
      for(const key of ['completeDraftEmpty','completeProgressEmpty','completeLabDone','completeServiceDone','completeBothDone'])await mr(`manual complete commits both versions: ${key}`,key,'COMPLETED',1);
      await check('already COMPLETED appointment is not dirtied by completion','SELECT mr.status,mr.version_number,ap.status,ap.version_number FROM medical_record mr JOIN appointment ap ON ap.appointment_id = mr.appointment_id WHERE mr.med_record_id = ?',[a.mMR_completeAptAlreadyDone],[['COMPLETED',1,'COMPLETED',0]]);
      for(const [key,state]of [['completeLabPending','DRAFT'],['completeServicePending','IN_PROGRESS'],['completeMixed','DRAFT']])await mr(`failed completion leaves state/version untouched: ${key}`,key,state,0);
      await check('locked modification/stale version cannot overwrite original content','SELECT clinical_notes,status,version_number FROM medical_record WHERE med_record_id = ?',[a.mMR_updateLocked],[['Original notes','LOCKED',0]]);
      await check('other doctor cannot modify before stale-version check','SELECT clinical_notes,status,version_number FROM medical_record WHERE med_record_id = ?',[a.mMR_updateOtherDoctor],[['Original notes','DRAFT',0]]);
      await check('lock commits once without conclusion requirement','SELECT status,version_number,clinical_conclusion,conclusion_type FROM medical_record WHERE med_record_id = ?',[a.mMR_lockCompleted],[['LOCKED',1,null,null]]);
    } else {
      for(const [key,status,received]of [['billingPartial','PARTIAL',10000],['billingExact','PAID',50000],['billingOver','PAID',60000],['billingMissingInvoice','UNPAID',0]]) {
        await check(`sync sums lab + service and state, does not auto-complete: ${key}`,'SELECT mr.total_price,mr.status,mr.version_number,pr.total_price,pr.received_amount,pr.payment_status,(SELECT COUNT(*) FROM payment_record p WHERE p.med_record_id = mr.med_record_id) FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a[`mMR_${key}`]],[[50000,'DRAFT',2,50000,received,status,1]]);
        const timeExpr=target==='java'?"TO_CHAR(paid_at,'YYYY-MM-DD\"T\"HH24:MI:SS')":"DATE_FORMAT(paid_at,'%Y-%m-%dT%H:%i:%s')";
        await check(`sync leaves paidAt untouched: ${key}`,`SELECT ${timeExpr} FROM payment_record WHERE med_record_id = ?`,[a[`mMR_${key}`]],[[key==='billingMissingInvoice'?null:'2026-11-02T10:00:00']]);
      }
      await check('snapshot totals include RESULT_AVAILABLE and SAMPLE_COLLECTED, exclude consultation fee','SELECT mr.total_price,mr.version_number,pr.total_price FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.mMR_billingMixed],[[63000,1,63000]]);
      await check('snapshot prices not repriced from current catalog','SELECT li.snapshot_price FROM lab_test_request_item li WHERE li.lab_test_request_id = ?',[a.mReq_billingMixed_lab],[[11000]]);
      await check('failed nested sync/payment rollback total/version/invoice together','SELECT mr.total_price,mr.version_number,pr.total_price,(SELECT COUNT(*) FROM lab_test_request lr WHERE lr.med_record_id = mr.med_record_id) FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.mMR_billingRollback],[[999,0,999,0]]);
      await check('new invoice rolled back with caller failure','SELECT COUNT(*) FROM payment_record WHERE med_record_id = ?',[a.mMR_billingZeroMissing],[[0]]);
      await check('zero expected amount is UNPAID even with received > 0; no dirty MR update','SELECT mr.total_price,mr.version_number,pr.received_amount,pr.payment_status FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.mMR_billingZeroTotal],[[0,0,50000,'UNPAID']]);
      await check('status update with unchanged sums does not dirty MR','SELECT status,version_number,total_price FROM medical_record WHERE med_record_id = ?',[a.mMR_statusPaid],[['IN_PROGRESS',0,30000]]);
      for(const key of ['statusDraft','statusUnpaid','statusPartial','statusMissing','statusCompleted','statusLocked'])await check(`workflow rejects update before item mutation: ${key}`,'SELECT status FROM lab_test_request WHERE lab_test_request_id = ?',[a[`mReq_${key}_lab`]],[['NOT_COLLECTED']]);
      for(const key of ['requestIN_PROGRESS','requestCOMPLETED','requestLOCKED'])await check(`non-DRAFT request creation rolls back: ${key}`,'SELECT COUNT(*) FROM lab_test_request WHERE med_record_id = ?',[a[`mMR_${key}`]],[[0]]);
      await check('cash caller syncs billing and propagates PAID after real payment','SELECT mr.status,mr.version_number,pr.payment_status,pr.received_amount,(SELECT COUNT(*) FROM payment_transaction pt WHERE pt.payment_record_id = pr.payment_record_id) FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.mMR_billingZero],[['IN_PROGRESS',3,'PAID',50000,1]]);
      await check('cash marks both internal request invoices paid','SELECT payment_status FROM lab_test_request WHERE med_record_id = ?',[a.mMR_billingZero],[['PAID']]);
      await check('cash marks service paid','SELECT payment_status FROM medical_service_request WHERE med_record_id = ?',[a.mMR_billingZero],[['PAID']]);
      for(const key of ['resultAutoLab','resultAutoMixed','resultAutoService'])await mr(`real result caller auto-completes MR and appointment: ${key}`,key,'COMPLETED',1);
      await mr('unfinished service prevents automatic completion','resultStillPending','IN_PROGRESS',0);
      for(const key of ['resultAutoLab','resultAutoMixed'])await check(`result rewrite after auto-completion cannot change data: ${key}`,'SELECT r.result_data FROM lab_test_result r JOIN lab_test_request lr ON lr.lab_test_request_id = r.lab_test_request_id WHERE lr.med_record_id = ?',[a[`mMR_${key}`]],[['Synthetic completed lab result']]);
    }
  }finally{await db.close();}
  const report={target,suite,source:'live-database-readback',collectionHash:http.metadata.collectionHash,manifestHash:http.metadata.manifestHash,checkedAt:new Date().toISOString(),checks,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length,pass:checks.every(c=>c.pass)};
  writeJson(path.join(root,'reports',`${target}-${suite}-db19.json`),report);
  console.log(`${target}/${suite}: ${report.passed}/${checks.length} DB checks pass.`);return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','verify-medical-record19.mjs')){try{if(!(await verifyMedical19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(e){console.error(`MR DB check: ${safeError(e)}`);process.exitCode=1;}}
