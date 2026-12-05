import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {root,runtime,readJson,writeJson,environmentValues} from './common.mjs';
import {aggregateIssue19} from './aggregate-issue19.mjs';
const requirements=[
  ['Scheduling filters and final sorting',['SA19-148-filter-order','SA19-148-filter-range','SA19-148-filter-combined','SA19-148-filter-contradictory']],
  ['Scheduling create/update, doctor/room conflicts and inclusive date',['SA19-146-create','SA19-150-update','SA19-146-doctor-conflict','SA19-146-room-conflict','SA19-146-today-inclusive']],
  ['Scheduling inactive/account fallback side effects',['SA19-146-inactive-doctor-reactivates','SA19-146-account-id-fallback','SA19-150-update-account-id-fallback']],
  ['DELETE actual 400 and Excel/capacity CHECK/rollback',['SA19-151-delete-existing','SA19-147-import-header-only','SA19-147-import-excel-date-capacity-zero','SA19-147-import-dmy-capacity-zero','SA19-147-import-rollback']],
  ['Appointment online/walk-in/capacity/fee snapshots',['SA19-152-online','SA19-153-walk-in','SA19-152-full','SA19-153-full','SA19-154-snapshot','SA19-152-foreign-specialty-fee']],
  ['Appointment list and check-in/start/cancel',['SA19-155-filter-and','SA19-156-check-in','SA19-157-start','SA19-158-cancel-online']],
  ['Manual vs webhook expiry and APT/DK/MR/PR dispatch',['SA19-159-pay-manualExpired','SA19-160-expired','SA19-160-pay-apt','SA19-160-pay-dk','SA19-160-dispatch-pay-MR','SA19-160-dispatch-pay-PR']],
  ['MedicalRecord authority/ownership distinction',['MR19-162-patient-cross-owner','MR19-163-patient-filter-denied','MR19-163-doctor-can-list-other-doctor']],
  ['MedicalRecord stale version/COMPLETED editable/auto-complete',['MR19-164-stale-1','MR19-164-stale-after-success','MR19-164-completed-editable','MR19-164-auto-complete-draft']],
  ['Billing initialize/sync and real workflow callers',['MR19-161-create-doctor','MR19-SVC-read-billingMixed-all-status-snapshot-sum','MR19-SVC-cash-pay-after-billing','MR19-SVC-read-resultAutoLab-auto-state','MR19-SVC-read-resultAutoService-auto-state']],
  ['Lab Page branches/paid visibility/snapshot',['LAB19-168-filter-global','LAB19-168-filter-global-status','LAB19-168-filter-mr','LAB19-168-filter-mr-status','LAB19-169-snapshot']],
  ['Lab status/duplicate409/after auto-completion',['LAB19-170-collect','LAB19-172-duplicate-409','LAB19-176-edit-after-auto','LAB19-172-replay-after-auto-state-before-duplicate']],
  ['MedicalService Page/snapshot/inactive/duplicate400',['SVC19-178-filter-global','SVC19-178-filter-global-status','SVC19-178-filter-mr','SVC19-178-filter-mr-status','SVC19-177-inactive-service-rejected','SVC19-181-duplicate-400','SVC19-185-edit-after-auto']],
  ['Lab PDF bytes/headers/missing404/overwrite',['LAB19-175-missing-file-empty-404','LAB19-175-download-existing','LAB19-175-download-overwritten','LAB19-175-denied-upload-preserves-bytes']],
  ['MedicalService PDF bytes/headers/missing404/overwrite',['SVC19-184-missing-file-empty-404','SVC19-184-download-existing','SVC19-184-download-overwritten','SVC19-184-denied-upload-preserves-bytes']],
  ['Admission transitions/current price/days/no added ownership-conclusion',['ADM19-189-create-flow','ADM19-190-PENDING-to-ADMITTED','ADM19-190-ADMITTED-to-DISCHARGED','ADM19-190-flow-discharge-current-price-leap-two-days']],
  ['Admission NURSE and vital state guards',['ADM19-192-nurse-create','ADM19-193-edit-state-PENDING','ADM19-193-edit-state-CANCELLED','ADM19-193-edit-state-DISCHARGED']],
  ['Revenue inclusive dates/SUCCESS-only/group order/filter/quantity expense',['REV19-194-month','REV19-194-first-day','REV19-194-last-day','REV19-194-default-from-with-explicit-to','REV19-194-gateway-trim','REV19-194-after-quantity-change-filtered']],
];
const exports19=['status19.mjs','status-medical-record19.mjs','status-lab19.mjs','status-service19.mjs','status-admission19.mjs','status-revenue19.mjs'];
export function finalReview19(){
  const batch=readJson(path.join(root,'reports','final-review19-exits.json'));assert.equal(batch.complete,true,'Complete all 20 live runs before final acceptance');
  const latest=new Map();for(const run of batch.runs)latest.set(`${run.target}/${run.suite}`,run);assert.equal(latest.size,20);
  for(const run of latest.values()){
    assert.equal(run.completeCapture,true);assert.ok([0,1].includes(run.exitCode));if(run.target==='java'){assert.equal(run.exitCode,0);assert.equal(run.acceptancePassed,true);assert.equal(run.assertionFailures,0);assert.equal(run.runtimeFailures,0);}
    const report=readJson(path.join(root,'reports',`${run.target}-${run.suite}.json`));assert.ok(Date.parse(report.metadata.startedAt)>=Date.parse(run.startedAt),'Old HTTP report cannot replace final batch');assert.ok(Date.parse(report.metadata.finishedAt)<=Date.parse(run.finishedAt));assert.equal(report.metadata.assertions,run.assertions);
    const kind=run.suite.startsWith('medical-record')||run.suite==='admission'?'db':'state',state=readJson(path.join(root,'reports',`${run.target}-${run.suite}-${kind}19.json`));assert.ok(Date.parse(state.checkedAt)>=Date.parse(report.metadata.finishedAt)&&Date.parse(state.checkedAt)<=Date.parse(run.finishedAt),'DB evidence must fall inside this actual child-process window');
  }
  const tests=readJson(path.join(root,'reports','framework-tests.json'));assert.equal(tests.pass,true);
  const statuses=[];for(const script of exports19){const started=Date.now(),result=spawnSync(process.execPath,[path.join('scripts',script)],{cwd:root,encoding:'utf8',timeout:120000});console.log((result.stdout??'').trim());assert.ok([0,1].includes(result.status));const files={'status19.mjs':['issue19','issue19-status.json'],'status-medical-record19.mjs':['issue19-medical-record','medical-record-status19.json'],'status-lab19.mjs':['issue19-lab','lab-status19.json'],'status-service19.mjs':['issue19-service','service-status19.json'],'status-admission19.mjs':['issue19-admission','admission-status19.json'],'status-revenue19.mjs':['issue19-revenue','revenue-status19.json']},[dir,file]=files[script],status=readJson(path.join(root,'evidence',dir,file));assert.ok(Date.parse(status.checkedAt)>=started,'Status export failed or was stale');assert.equal(status.frameworkTests.pass,true);statuses.push({script,exitCode:result.status,checkedAt:status.checkedAt});}
  const audit=aggregateIssue19(),all=[];for(const file of ['scheduling-appointment-cases.json','medical-record-cases19.json','lab-cases19.json','service-cases19.json','admission-cases19.json','revenue-cases19.json'])all.push(...readJson(path.join(root,file)).cases);
  const requirementsChecked=requirements.map(([requirement,caseIds])=>{for(const id of caseIds)assert.ok(all.some(c=>c.id===id),`Missing issue-spec case: ${id}`);return {requirement,caseIds,pass:true};});
  const dir=path.join(root,'evidence','issue19-completion'),result={issue:19,source:'final-live-replay-plus-independent-source-and-evidence-review',checkedAt:new Date().toISOString(),primaryEndpoints:49,contractPreparationComplete:true,cases:audit.cases,javaAssertions:audit.javaAssertions,dbChecks:audit.dbChecks,pdfByteChecks:audit.pdfByteChecks,fileChecks:audit.fileChecks,frameworkTests:tests,liveRuns:latest.size,attempts:batch.runs.length,allJavaPassed:true,phpParityPassed:audit.phpParityPassed,requirementsChecked,statusExports:statuses,sourceAndEvidenceGates:audit.verifiedSuites,remaining:['PHP behavioral/header/payload parity and missing implementation routes','Independent MySQL concurrency/lifecycle/expiry #14/#48 and source-only unreachable service branches'],mainPreservedAt:'e186612d962f4269f8a24771866db1906778d67c',branch:'feat/19-contract-test',uncommitted:true};
  const artifacts={'final-review19.json':JSON.stringify(result,null,2)+'\n','final-review19-exits.json':JSON.stringify(batch,null,2)+'\n','framework-tests.json':fs.readFileSync(path.join(root,'reports','framework-tests.json'),'utf8'),'framework-tests.tap':fs.readFileSync(path.join(root,'reports','framework-tests.tap'),'utf8')};
  const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));for(const target of ['java','local'])for(const [key,value]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/token|secret|password/i.test(key))secrets.push(value);
  for(const [name,content]of Object.entries(artifacts)){assert.ok(!/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content));assert.ok(!secrets.some(s=>typeof s==='string'&&s.length>=8&&content.includes(s)));fs.writeFileSync(path.join(dir,name),content);}
  const lines=['# Final review — Issue #19','',`Completed ${result.checkedAt} (UTC). Full fresh replay: **20 suite/target runs**, Java before PHP for all ten collections.`,
    '',`**49/49 endpoints, ${result.cases} cases, ${result.javaAssertions} Java assertions, ${result.dbChecks} independent DB checks, ${result.pdfByteChecks} PDF byte/header checks, ${result.fileChecks} filesystem checks**. All Java gates pass. Harness **${tests.tests}/${tests.tests}** passes. PHP parity: **${result.phpParityPassed}**.`,
    '','## Corrections made in this review','',
    '- Added Scheduling today-inclusive create, inactive doctor/account reactivation, accountId fallback create/update; fixture proves accountId does not collide with a doctorId; DB verifies side effects and versions.',
    '- Added explicit generated MedicalService updatedAt projection for Billing caller probes; no money/null/version/header relaxation.',
    '- Lab independent PDF gate now checks exact Content-Type and filename as well as bytes/SHA-256; identical wrong headers cannot pass via stored flags.',
    '- Scheduling and MedicalRecord DB evidence now binds collection/fixture hashes and exact seeded aliases to the corresponding HTTP run; checkedAt must fall inside its actual child-process window.',
    '- All-part audit recompiles every collection script, checks every assertion executed, all 49 method/path/auth policies against pinned inventory, unique role matrices, hashes/provenance/time order, underlying DB/PDF/reference facts and freshly recomputed comparisons.',
    '- Updated per-part status progress to 49/49 instead of stale partial-stage remaining counts; complete actual process exits and fresh capture dates retained.',
    '','## Issue specification → executable cases','',
    '| Requirement | Verified case IDs |','|---|---|',...requirementsChecked.map(r=>`| ${r.requirement} | ${r.caseIds.join(', ')} |`),
    '','## Scope and unresolved acceptance','',
    '- Contract preparation and all requested endpoint groups are covered. Java quirks remain expected: DELETE 400, import CHECK capacity 0, role/ownership differences, 409 vs400 duplicates and schema-limited null branches.',
    '- PHP failures stay failures/pending. A matching unchanged fixture is not proof of a PHP guard/rollback implementation.',
    '- MySQL race/lock/expiry integration #14/#48 is separate and reuses these expected contracts. No source/schema/permissions are changed to fabricate success.',
    '- No remote issue state changed. Main remains e186612; source/evidence staged on feat/19-contract-test; no commit/push/PR.',
    '','[All-part endpoint audit](STATUS.md) · [Raw final process exits](final-review19-exits.json) · [Final review JSON](final-review19.json)',''];
  fs.writeFileSync(path.join(dir,'FINAL_REVIEW19.md'),lines.join('\n'));console.log(`Final #19 review: ${result.cases} cases / ${result.javaAssertions} Java assertions; PHP parity=${result.phpParityPassed}.`);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','final-review19.mjs')){try{finalReview19();}catch(e){console.error(`Final #19 review: ${e.message}`);process.exitCode=1;}}
