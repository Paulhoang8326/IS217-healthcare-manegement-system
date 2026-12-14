import path from 'node:path';
import assert from 'node:assert/strict';
import {connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson,safeError} from './common.mjs';

// Read-only DB acceptance after each sequential collection; no synthetic endpoints or mocks.
export async function verifyState19(target,suite) {
  if(!['java','local'].includes(target)||!['scheduling','appointment'].includes(suite))throw new Error('Invalid target/suite');
  const db=await connect(target,prepare()),a=readJson(path.join(runtime,`${target}.fixture-state.json`)).aliases;
  const http=readJson(path.join(root,'reports',`${target}-${suite}.json`));
  assert.deepStrictEqual(http.aliases,a,'DB check must belong to the exact seeded HTTP run');
  const checks=[];
  async function check(name,sql,binds,expected) {
    try {
      const result=await db.query(sql.replaceAll('?',()=>target==='java'?`:b${(check.bindIndex=(check.bindIndex??0)+1)}`:'?'),binds);
      const rows=target==='java'?result.rows:result.map(r=>Object.values(r));
      const actual=await Promise.all(rows.map(r=>Promise.all(r.map(async v=>{
        if(v&&typeof v.getData==='function')v=await v.getData();
        return v===null?null:typeof v==='number'?v:String(v);
      }))));
      assert.deepStrictEqual(actual,expected);
      checks.push({name,pass:true,expected,actual});
    } catch(error) {checks.push({name,pass:false,error: safeError(error),details:error.code==='ERR_ASSERTION'?error.message:'Database readback failed',expected});}
    check.bindIndex=0;
  }
  try {
    if(suite==='scheduling') {
      await check('import CHECK and duplicate failures rollback every data row', 'SELECT COUNT(*) FROM doctor_schedule',[],[[11]]);
      // Distinct aliases preserve both columns in mysql2 object rows. Selecting
      // two columns named is_active silently discarded the doctor's value.
      for(const [doctor,account]of [['doctorInactive','inactiveAccount'],['s19DoctorFallback','s19AccountFallback']])await check(`doctor/account activation persists: ${doctor}`,'SELECT d.is_active AS doctor_active,ac.is_active AS account_active FROM doctor d JOIN account ac ON ac.account_id = d.account_id WHERE d.doctor_id = ? AND ac.account_id = ?',[a[doctor],a[account]],[[1,1]]);
      await check('account lookup is not an accidental doctor-ID match','SELECT COUNT(*) FROM doctor WHERE doctor_id = ?',[a.s19AccountFallback],[[0]]);
      await check('account fallback create/update preserves counters and versions','SELECT max_capacity,current_booking_count,last_queue_number,version_number,note FROM doctor_schedule WHERE doctor_id = ?',[a.s19DoctorFallback],[[45,0,0,1,'CT19-fallback-updated']]);
      await check('failed update/delete preserve booked schedule','SELECT max_capacity,current_booking_count,last_queue_number,version_number FROM doctor_schedule WHERE doctor_schedule_id = ?',[a.s19Schedule],[[50,17,17,0]]);
      await check('create then update preserve identity and commit note=null','SELECT max_capacity,current_booking_count,last_queue_number,note,version_number FROM doctor_schedule WHERE schedule_date = '+(target==='java'?"TO_DATE('2032-02-22','YYYY-MM-DD')":"'2032-02-22'")+' AND doctor_id = ?',[a.doctor],[[60,0,0,null,1]]);
    } else {
      await check('reserve/cancel preserve queue audit and all rejected bookings rollback','SELECT current_booking_count,last_queue_number,version_number FROM doctor_schedule WHERE doctor_schedule_id = ?',[a.s19Schedule],[[19,20,4]]);
      for(const name of ['free','full','past']) {
        // past owns its fixed seeded reservation; failed creation must not add another.
        await check(`no failed booking persisted: ${name}`,'SELECT COUNT(*) FROM appointment WHERE patient_id = ?',[a[`s19Patient_${name}`]],[[name==='past'?1:0]]);
      }
      for(const [patient,status,amount,paid] of [['online','CANCELLED',0,'UNPAID'],['foreignFee','PENDING',0,'UNPAID'],['walk','IN_PROGRESS',150000,'PAID']]) {
        await check(`created appointment/invoice ${patient}`,'SELECT ap.status,pr.received_amount,pr.payment_status FROM appointment ap JOIN payment_record pr ON pr.appointment_id = ap.appointment_id WHERE ap.patient_id = ?',[a[`s19Patient_${patient}`]],[[status,amount,paid]]);
      }
      for(const name of ['manual','manualExpired']) {
        await check(`manual full amount and status ${name}`,'SELECT ap.status,pr.received_amount,pr.payment_status,ap.version_number FROM appointment ap JOIN payment_record pr ON pr.appointment_id = ap.appointment_id WHERE ap.appointment_id = ?',[a[`s19Apt_${name}`]],[[name==='manual'?'IN_PROGRESS':'CONFIRMED',150000,'PAID',name==='manual'?3:1]]);
        await check(`manual exactly one CASH transaction ${name}`,'SELECT pt.gateway,pt.transfer_type,pt.content,pt.description,pt.transfer_amount,pt.confirmed_by_account_id,pt.receipt_number,pt.process_status,pt.raw_data FROM payment_transaction pt JOIN payment_record pr ON pr.payment_record_id = pt.payment_record_id WHERE pr.appointment_id = ?',[a[`s19Apt_${name}`]],[['CASH','in','manual','Manual payment confirmed by receptionist: Synthetic manual',150000,a.accountRECEPTIONIST,`CT19-${name}`,'SUCCESS','{}']]);
      }
      await check('walk-in CASH transaction retains distinct Java transferType/content/rawData','SELECT pt.gateway,pt.transfer_type,pt.content,pt.description,pt.raw_data,pt.transfer_amount,pt.confirmed_by_account_id,pt.receipt_number,pt.process_status FROM payment_transaction pt JOIN payment_record pr ON pr.payment_record_id = pt.payment_record_id JOIN appointment ap ON ap.appointment_id = pr.appointment_id WHERE ap.patient_id = ?',[a.s19Patient_walk],[['CASH','cash','Synthetic cash','Synthetic cash','Synthetic cash',150000,a.accountRECEPTIONIST,'CT19-WALK','SUCCESS']]);
      await check('expired webhook rollback retains PENDING/unpaid/version','SELECT ap.status,pr.received_amount,pr.payment_status,ap.version_number FROM appointment ap JOIN payment_record pr ON pr.appointment_id = ap.appointment_id WHERE ap.appointment_id = ?',[a.s19Apt_webExpired],[['PENDING',0,'UNPAID',0]]);
      await check('missing invoice failure does not change appointment','SELECT status,version_number FROM appointment WHERE appointment_id = ?',[a.s19Apt_noInvoice],[['PENDING',0]]);
      for(const name of ['webApt','webDk','webDescription','webCode','webRawHeader','webBlankHeader','webNullId'])await check(`webhook ${name} commits exactly once`,'SELECT ap.status,ap.version_number,pr.received_amount,pr.payment_status,(SELECT COUNT(*) FROM payment_transaction pt WHERE pt.payment_record_id = pr.payment_record_id) FROM appointment ap JOIN payment_record pr ON pr.appointment_id = ap.appointment_id WHERE ap.appointment_id = ?',[a[`s19Apt_${name}`]],[['CONFIRMED',1,150000,'PAID',1]]);
      await check('offset date drops offset rather than converting timezone','SELECT '+(target==='java'?"TO_CHAR(transaction_date,'YYYY-MM-DD\"T\"HH24:MI:SS')":"DATE_FORMAT(transaction_date,'%Y-%m-%dT%H:%i:%s')")+' FROM payment_transaction WHERE sepay_transaction_id = ?',['190001'],[['2026-12-01T10:20:30']]);
      await check('blank gateway defaults to SEPAY','SELECT gateway FROM payment_transaction WHERE sepay_transaction_id = ?',['190006'],[['SEPAY']]);
      await check('MR dispatch invokes real Payment service and marks request PAID','SELECT mr.status,pr.payment_status AS invoice_status,pr.received_amount,lr.payment_status AS request_status FROM medical_record mr JOIN payment_record pr ON pr.med_record_id = mr.med_record_id JOIN lab_test_request lr ON lr.med_record_id = mr.med_record_id WHERE mr.med_record_id = ?',[a.s19Record],[['IN_PROGRESS','PAID',50000,'PAID']]);
      await check('PR dispatch invokes real Payment service','SELECT payment_status,received_amount FROM payment_record WHERE prescription_id = ?',[a.prescription1],[['PAID',2501]]);
      for(const id of ['190201','190202'])await check(`MR/PR replay does not duplicate transaction ${id}`,'SELECT COUNT(*) FROM payment_transaction WHERE sepay_transaction_id = ?',[id],[[1]]);
      await check('already paid MR/PR dispatch does not create transactions','SELECT COUNT(*) FROM payment_transaction WHERE sepay_transaction_id IN (\'190101\',\'190102\',\'190103\')',[],[[0]]);
    }
  } finally {await db.close();}
  const report={target,suite,source:'live-database-readback',collectionHash:http.metadata.collectionHash,manifestHash:http.metadata.manifestHash,checkedAt:new Date().toISOString(),checks,passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length,pass:checks.every(x=>x.pass)};
  writeJson(path.join(root,'reports',`${target}-${suite}-state19.json`),report);
  console.log(`${target}/${suite} DB readback: ${report.passed}/${checks.length} checks pass.`);
  return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','verify-state19.mjs')) {
  try{if(!(await verifyState19(process.argv[2],process.argv[3])).pass)process.exitCode=1;}catch(error){console.error(`State19: ${safeError(error)}`);process.exitCode=1;}
}
