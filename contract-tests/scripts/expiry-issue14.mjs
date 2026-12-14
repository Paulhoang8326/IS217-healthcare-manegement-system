import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {seed19} from './fixtures19.mjs';
import {connect, prepare} from './fixtures.mjs';
import {verifyJar} from './verify-jar.mjs';
import {root, runtime, baseline, readJson, writeJson, environmentValues, safeError} from './common.mjs';

export async function expiryIssue14(target, container) {
  assert.ok(['java','local'].includes(target));
  if (target==='local') assert.match(container??'',/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/);
  const startedAt=new Date().toISOString(), build=verifyJar();
  await seed19(target);
  const env=environmentValues(readJson(path.join(root,'env',`${target}.json`)));
  const aliases=readJson(path.join(runtime,`${target}.aliases.json`));
  const db=await connect(target,prepare());
  const sql=async(query,binds=[])=>{
    let index=0;
    const r=await db.query(query.replaceAll('?',()=>target==='java'?':'+(++index):'?'),binds);
    return target==='java'?r.rows:Array.isArray(r)?r.map(row=>Object.values(row)):[];
  };
  let java=null, javaLog=null;
  try {
    // Suppress expiry of the unrelated #19 rows, preserving all statuses/invoices.
    await db.query('UPDATE appointment SET payment_expires_at=NULL');
    await db.commit();
    const probe=await fetch(env.baseUrl+'/api/doctor-schedules/'+aliases.s19Schedule,{headers:{Authorization:'Bearer '+env.tokenADMIN}});
    assert.equal(probe.status,200);
    assert.equal((await probe.json()).note,'contract19-v1');
    const appointments=[];
    for(const [name,patient,expiry]of [['past','free','2020-01-01 00:00:00'],['due-at-prepare','full','now'],['future','online','2032-02-20 23:59:59'],['null','walk',null]]) {
      const response=await fetch(env.baseUrl+'/api/appointments',{method:'POST',headers:{Authorization:'Bearer '+env.tokenADMIN,'Content-Type':'application/json'},
        body:JSON.stringify({patientId:aliases['s19Patient_'+patient],doctorScheduleId:aliases.s19Schedule,initialSymptoms:'Issue14 expiry',visitReason:'Synthetic scheduler acceptance'})});
      assert.equal(response.status,201,`Cannot prepare ${name}`);
      const body=await response.json();
      assert.equal(body.status,'PENDING');
      const expression=expiry==='now'?(target==='java'?"CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP)":'UTC_TIMESTAMP(6)')
        :expiry===null?'NULL':target==='java'?"TO_TIMESTAMP(?,'YYYY-MM-DD HH24:MI:SS')":'?';
      await sql(`UPDATE appointment SET payment_expires_at=${expression} WHERE appointment_id=?`,[...(expiry!==null&&expiry!=='now'?[expiry]:[]),body.appointmentId]);
      appointments.push({name,id:body.appointmentId,queue:body.queueNum,expected:name==='past'||name==='due-at-prepare'?'PAYMENT_EXPIRED':'PENDING'});
    }
    await db.commit();
    const schedule=async()=>sql('SELECT current_booking_count,last_queue_number,version_number FROM doctor_schedule WHERE doctor_schedule_id=?',[aliases.s19Schedule]);
    const states=async()=>sql('SELECT ap.appointment_id,ap.status,ap.queue_num,ap.version_number,CASE WHEN ap.cancelled_at IS NULL THEN 0 ELSE 1 END AS cancelled,pr.payment_status,pr.received_amount,CASE WHEN ap.paid_at IS NULL THEN 0 ELSE 1 END AS paid FROM appointment ap JOIN payment_record pr ON pr.appointment_id=ap.appointment_id ORDER BY ap.appointment_id');
    const before={schedule:await schedule(),appointments:await states(),transactions:await sql('SELECT COUNT(*) FROM payment_transaction')};
    let command;
    if(target==='java') {
      // Execute the unmodified @Scheduled method in the pinned JVM, with only
      // its documented delay overridden. No test endpoint or reflection hook.
      const jar=path.join(runtime,'java/target/healthcare-backend-0.0.1-SNAPSHOT.jar');
      javaLog=fs.openSync(path.join(runtime,'issue14-expiry-java.log'),'w');
      const args=['-Duser.timezone=UTC','-jar',jar,'--spring.config.location=file:'+path.join(runtime,'java.properties').replaceAll('\\','/'),
        '--server.port=18029','--appointments.payment-expiry-scan-delay-ms=1000'];
      java=spawn('java',args,{cwd:root,windowsHide:true,stdio:['ignore',javaLog,javaLog]});
      command=['java',...args];
    } else {
      command=['docker','exec','-e','DB_DATABASE=healthcare_contract18',container,'php','artisan','appointments:expire-payment-reservations'];
      execFileSync(command[0],command.slice(1),{cwd:root,timeout:45000,stdio:'pipe'});
    }
    let observed=false;
    const deadline=Date.now()+60000;
    while(Date.now()<deadline) {
      const rows=await states();
      if(appointments.filter(a=>a.expected==='PAYMENT_EXPIRED').every(a=>rows.find(r=>r[0]===a.id)?.[1]==='PAYMENT_EXPIRED')){observed=true;break;}
      if(java&&java.exitCode!==null)throw new Error('Pinned Java scheduler process exited early');
      await delay(500);
    }
    assert.equal(observed,true,'Actual scheduler did not expire due rows');
    const after={schedule:await schedule(),appointments:await states(),transactions:await sql('SELECT COUNT(*) FROM payment_transaction')};
    for(const item of appointments) {
      const row=after.appointments.find(r=>r[0]===item.id),expired=item.expected==='PAYMENT_EXPIRED';
      assert.deepEqual(row,[item.id,item.expected,item.queue,expired?1:0,expired?1:0,'UNPAID',0,0]);
    }
    for(const row of before.appointments.filter(r=>!appointments.some(a=>a.id===r[0])))assert.deepEqual(after.appointments.find(r=>r[0]===row[0]),row);
    assert.deepEqual(after.schedule,[[before.schedule[0][0]-2,before.schedule[0][1],before.schedule[0][2]+2]]);
    assert.deepEqual(after.transactions,before.transactions);
    if(target==='local')execFileSync(command[0],command.slice(1),{cwd:root,timeout:45000,stdio:'pipe'});
    else await delay(2200);
    const repeated={schedule:await schedule(),appointments:await states(),transactions:await sql('SELECT COUNT(*) FROM payment_transaction')};
    assert.deepEqual(repeated,after,'Repeated scheduler must not release capacity twice');
    const report={issue:14,target,source:target==='java'?'live-pinned-java-scheduled-job-and-oracle':'live-artisan-command-and-mysql',
      baselineCommit:baseline.commit,javaJarSha256:build.jarSha256,startedAt,finishedAt:new Date().toISOString(),pass:true,
      cases:appointments,before,after,repeated,javaProcessId:java?.pid??null,
      notes:['due-at-prepare is a live DB-clock timestamp; exact equality boundary belongs to frozen-clock PHP tests',
        'Java delay is overridden to 1000ms; Laravel command is invoked twice; cron/fixedDelay cadence equivalence is not claimed']};
    writeJson(path.join(root,'reports','issue14',`${target}-expiry.json`),report);
    console.log(`${target} actual expiry job: due rows expired, future/null retained, invoice/transaction stable, second sweep idempotent: PASS`);
    return report;
  } finally {
    if(java&&java.exitCode===null) {
      java.kill();
      await Promise.race([new Promise(resolve=>java.once('exit',resolve)),delay(5000)]);
    }
    if(javaLog!==null)fs.closeSync(javaLog);
    await db.close();
  }
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','expiry-issue14.mjs')) {
  try {await expiryIssue14(process.argv[2],process.argv[3]);}
  catch(error) {writeJson(path.join(root,'reports','issue14',`${process.argv[2]}-expiry.json`),{issue:14,target:process.argv[2],pass:false,error:safeError(error),message:error.message.replace(/'[^']*'/g,"'<redacted>'"),checkedAt:new Date().toISOString()});console.error(`Issue14 expiry failed: ${safeError(error)}; inspect response-only report`);process.exitCode=1;}
}
