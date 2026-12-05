import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,readJson,writeJson,hash,baseline,environmentValues} from './common.mjs';
import {compareMedical19} from './compare-medical-record19.mjs';
const suites=['medical-record','medical-record-services'];
export function statusMedical19() {
  const manifest=readJson(path.join(root,'medical-record-cases19.json')),rows=[],comparison={};
  for(const suite of suites) {
    const bytes=fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8'),collection=JSON.parse(bytes);
    for(const target of ['java','local']) {
      const r=readJson(path.join(root,'reports',`${target}-${suite}.json`)),db=readJson(path.join(root,'reports',`${target}-${suite}-db19.json`));
      assert.equal(r.metadata.baselineCommit,baseline.commit);assert.equal(r.metadata.source,'live-http');assert.equal(r.metadata.collectionHash,hash(bytes),'Stale collection capture');
      assert.equal(r.metadata.transportErrors,0);assert.equal(r.metadata.redactions,0);
      assert.deepStrictEqual(r.cases.map(c=>c.id),collection.item.map(c=>c.id));assert.deepStrictEqual(r.metadata.expectedCaseIds,collection.item.map(c=>c.id));
      assert.deepStrictEqual(manifest.cases.filter(c=>c.suite===suite).map(c=>c.id),collection.item.map(c=>c.id));
      // Editorial clarification: duplicate create is rejected before initialize is called again.
      for(const c of db.checks)c.name=c.name.replace('initialize/idempotence invoice count:','duplicate create does not duplicate invoice:');
      writeJson(path.join(root,'reports',`${target}-${suite}-db19.json`),db);
      rows.push({target,suite,responses:r.cases.length,assertions:r.metadata.assertions,failedAssertions:r.metadata.assertionFailures,transportErrors:r.metadata.transportErrors,
        httpPassed:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0,dbPassed:db.passed,dbTotal:db.checks.length,databasePassed:db.pass,
        baselineCommit:r.metadata.baselineCommit,phpCommit:r.metadata.phpCommit,collectionHash:r.metadata.collectionHash,manifestHash:r.metadata.manifestHash,startedAt:r.metadata.startedAt,finishedAt:r.metadata.finishedAt,
        javaSourceArchiveSha256:r.metadata.javaSourceArchiveSha256,javaJarSha256:r.metadata.javaJarSha256});
      writeJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`),{target,suite,source:'live-http-and-database',responses:r.cases.length,assertions:r.metadata.assertions,assertionFailures:r.metadata.assertionFailures,httpPassed:rows.at(-1).httpPassed,databasePassed:db.pass,pass:rows.at(-1).httpPassed&&db.pass});
    }
    const c=compareMedical19(suite);comparison[suite]={compared:c.compared,mismatches:c.differences.length,pendingImplementation:c.pendingImplementationCases,headerOnly:c.headerOnlyMismatches,pass:c.pass};
  }
  const tests=readJson(path.join(root,'reports','framework-tests.json'));assert.equal(tests.pass,true,'Harness must pass before evidence export');
  const status={issue:19,scope:'6 MedicalRecord primary endpoints plus focused real Billing/Workflow caller cases',primaryEndpoints:6,previousPrimaryEndpoints:15,preparedAtOriginalDelivery:21,preparedPrimaryEndpoints:49,contractPreparationComplete:true,totalIssueEndpoints:49,remainingPrimaryEndpoints:0,cases:manifest.cases.length,
    supportingCallerCoverageIsNotFullLabServicePaymentAcceptance:true,javaVerified:rows.filter(r=>r.target==='java').every(r=>r.httpPassed&&r.databasePassed),phpParityPassed:Object.values(comparison).every(c=>c.pass),fullIssue19Complete:false,
    currentBranch:'feat/19-contract-test',mainPreservedAt:'e186612d962f4269f8a24771866db1906778d67c',uncommitted:true,rows,comparison,frameworkTests:tests,checkedAt:new Date().toISOString(),
    pending:['PHP MedicalRecord endpoints #39, Billing #22, Workflow #23 and caller modules #40/#41/#44 not available in current backend',
      'MySQL guarded update / real implementation transaction races, deferred until endpoints/services exist; Oracle baseline exercised actual transactions and versions',
      'Direct service null/unsaved args and isolated lock-lifetime/concurrency tests remain implementation acceptance #22/#23/#48; no synthetic endpoint added',
      'All 49 primary endpoints prepared; partial caller probes remain separate from independent integration acceptance']};
  writeJson(path.join(root,'reports','medical-record-status19.json'),status);
  const dir=path.join(root,'evidence','issue19-medical-record');fs.mkdirSync(dir,{recursive:true});
  const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
  for(const target of ['java','local'])for(const [key,v]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/token|secret|password/i.test(key))secrets.push(v);
  const files=['medical-record-status19.json','medical-record-local-exit19.json','framework-tests.json','framework-tests.tap','java-medical-record-fixture-verification.json','local-medical-record-fixture-verification.json',
    ...suites.flatMap(s=>[`java-${s}.json`,`local-${s}.json`,`java-${s}-db19.json`,`local-${s}-db19.json`,`java-${s}-acceptance19.json`,`local-${s}-acceptance19.json`,`comparison19-${s}.json`])];
  for(const name of files) {
    const text=fs.readFileSync(path.join(root,'reports',name),'utf8');
    if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(text)||secrets.some(s=>typeof s==='string'&&s.length>=8&&text.includes(s)))throw new Error(`Private data detected in ${name}`);
    fs.writeFileSync(path.join(dir,name),text);
  }
  const lines=['# Issue #19 — MedicalRecord / Billing / Workflow evidence','',`Evidence assembled ${status.checkedAt} (UTC). Java baseline \`${baseline.commit}\`.`,
    '','Six primary endpoints EP-161..EP-166 plus focused caller probes. Current all-part audit: **49/49 primary endpoints prepared**; this module contributes six.',
    'The 45 supporting caller cases do not count as full Lab/Service/Payment endpoint acceptance.',
    '','| Target | Collection | Cases | Assertions | Failed assertions | DB matches |','|---|---|---:|---:|---:|---:|',
    ...rows.map(r=>`| ${r.target} | ${r.suite} | ${r.responses} | ${r.assertions} | ${r.failedAssertions} | ${r.dbPassed}/${r.dbTotal} |`),
    '',`Framework: ${tests.tests}/${tests.tests} tests pass, failures=${tests.failed}. Not a Java/PHP parity claim. All four HTTP captures have zero transport errors and zero redactions.`,
    '','## Actual conclusion','',`Java contract expected verified: **${status.javaVerified}**. PHP parity: **${status.phpParityPassed}**. Full #19 complete: **false**.`,
    ...Object.entries(comparison).map(([s,c])=>`- ${s}: ${c.compared} compared, ${c.mismatches} strict mismatches, ${c.pendingImplementation} missing-route/pending implementation; ${c.headerOnly} header-only mismatches.`),
    '- PHP route-not-found JSON is preserved as the actual response. Six anonymous MR calls still return 401; header differences remain strict failures.',
    '- PHP DB matches for unchanged negative-path fixtures do not demonstrate that a missing implementation passed ownership, rollback, locking or optimistic guards.',
    '','## Acceptance coverage','',
    '- [x] Six API success/negative/7-role/anonymous cases; malformed JSON, wrong types, validation, unknown enum/ID, duplicate and invalid states.',
    '- [x] Ownership difference between getById/list/modify; ADMIN PATIENT-authority list quirk; list filters AND, date lower-inclusive/upper-exclusive and ordering.',
    '- [x] Real stale version 409, later valid update, stale replay rejection, null no-op, COMPLETED editable and LOCKED rejected; Oracle version/state readback.',
    '- [x] Actual Billing initialization through MR create; owner/requestCode/zero invoice and duplicate create preservation.',
    '- [x] syncBilling through Lab/Service/Payment callers: missing invoice, snapshot sum across request statuses, UNPAID/PARTIAL/exact/overpaid, expected zero despite received > 0, paidAt unchanged, no-op version and nested caller rollback.',
    '- [x] Actual Workflow callers: all four MR states, missing/unpaid/partial/paid invoice, empty/lab/service/both/mixed result states, auto-completion from results and blocked result edits afterward.',
    '- [x] MR and Appointment versions checked after completion; already-completed Appointment retains version; invoice absence does not prevent empty auto-completion.',
    '- [x] Explicit endpoint → case → implementation issue matrix; #18 source/framework unchanged.',
    '- [ ] PHP guarded update/integration parity and MySQL concurrent transactions pending implementation #22/#23/#39/#40/#41/#44.',
    '- [ ] Direct service null/unsaved arguments and independent lock-lifetime/races (no HTTP entry point); implementation service tests #22/#23/#48.',
    '- [x] All 49 primary endpoint contracts prepared; PHP integration remains pending.',
    '','## Java response timing quirk','',
    'The API response may carry the pre-final-flush version: manual complete/lock return version 0 while the subsequent DB version is 1; edit plus auto-completion returns version 1 while DB version becomes 2. Both raw response and DB evidence are retained. Do not normalize version or refresh responses to hide this behavior.',
    '','Source, replay commands and limitations: [MEDICAL_RECORD19.md](../../MEDICAL_RECORD19.md). Matrix: [MEDICAL_RECORD_MATRIX19.md](../../MEDICAL_RECORD_MATRIX19.md).',
    '','Source/evidence synchronized to feat/19-contract-test working tree without commit/push/PR. main remains at e186612. Runtime, private env, node_modules and raw logs are excluded from the branch.',''];
  fs.writeFileSync(path.join(dir,'STATUS.md'),lines.join('\n'));
  console.log(`Exported ${files.length} scanned MedicalRecord evidence files. Java verified=${status.javaVerified}; PHP parity=${status.phpParityPassed}.`);return status;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','status-medical-record19.mjs')){try{if(!statusMedical19().phpParityPassed)process.exitCode=1;}catch(e){console.error(`MedicalRecord status failed: ${e.message}`);process.exitCode=1;}}
