import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,baseline,readJson,writeJson,hash,environmentValues} from './common.mjs';
import {compareAdmission19} from './compare-admission19.mjs';
export function statusAdmission19(){
  const manifest=readJson(path.join(root,'admission-cases19.json')),text=fs.readFileSync(path.join(root,'collections','admission.postman_collection.json'),'utf8'),collection=JSON.parse(text),rows=[];
  assert.equal(manifest.primaryEndpointCount,8);assert.equal(manifest.primaryEndpoints.length,8);
  const j=readJson(path.join(root,'reports','java-admission.json'));
  for(const target of ['java','local']){
    const r=readJson(path.join(root,'reports',`${target}-admission.json`)),db=readJson(path.join(root,'reports',`${target}-admission-db19.json`)),acceptance=readJson(path.join(root,'reports',`${target}-admission-acceptance19.json`)),fixture=readJson(path.join(root,'reports',`${target}-admission-fixture-verification.json`));
    assert.equal(r.metadata.baselineCommit,baseline.commit);assert.equal(r.metadata.source,'live-http');assert.equal(r.metadata.collectionHash,hash(text),'Stale Admission collection capture');assert.equal(r.metadata.transportErrors,0);assert.equal(r.metadata.redactions,0);
    assert.deepStrictEqual(r.cases.map(x=>x.id),collection.item.map(x=>x.id));assert.deepStrictEqual(r.metadata.expectedCaseIds,collection.item.map(x=>x.id));assert.deepStrictEqual(manifest.cases.map(x=>x.id),collection.item.map(x=>x.id));
    assert.equal(db.collectionHash,r.metadata.collectionHash);assert.equal(db.manifestHash,r.metadata.manifestHash);assert.equal(acceptance.assertions,r.metadata.assertions);assert.equal(fixture.pass,true);
    if(target==='local')assert.ok(Date.parse(r.metadata.startedAt)>=Date.parse(j.metadata.finishedAt),'Java baseline must run before PHP');
    rows.push({target,responses:r.cases.length,assertions:r.metadata.assertions,assertionFailures:r.metadata.assertionFailures,runtimeFailures:r.metadata.runtimeFailures,transportErrors:r.metadata.transportErrors,redactions:r.metadata.redactions,httpPassed:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0,dbPassed:db.passed,dbTotal:db.total,databasePassed:db.pass,fixtureRows:fixture.rows,fixtureValuesChecked:fixture.declaredValuesChecked,baselineCommit:r.metadata.baselineCommit,phpCommit:r.metadata.phpCommit,collectionHash:r.metadata.collectionHash,manifestHash:r.metadata.manifestHash,javaSourceArchiveSha256:r.metadata.javaSourceArchiveSha256,javaJarSha256:r.metadata.javaJarSha256,startedAt:r.metadata.startedAt,finishedAt:r.metadata.finishedAt});
  }
  const comparison=compareAdmission19(),tests=readJson(path.join(root,'reports','framework-tests.json'));assert.equal(tests.pass,true,'Harness tests must pass');
  const status={issue:19,implementationIssue:42,scope:'Admission requests, lifecycle/current bed pricing and vital records',newPrimaryEndpoints:8,previousPrimaryEndpoints:40,preparedAtOriginalDelivery:48,preparedPrimaryEndpoints:49,contractPreparationComplete:true,totalIssueEndpoints:49,remainingPrimaryEndpoints:0,supportingEndpoints:manifest.supportingEndpoints,cases:manifest.cases.length,primaryCases:manifest.cases.filter(x=>x.primary).length,
    javaVerified:rows.filter(x=>x.target==='java').every(x=>x.httpPassed&&x.databasePassed),phpParityPassed:comparison.pass,fullIssue19Complete:false,branch:'feat/19-contract-test',mainPreservedAt:'e186612d962f4269f8a24771866db1906778d67c',uncommitted:true,rows,
    comparison:{compared:comparison.compared,mismatches:comparison.differences.length,headerOnly:comparison.headerOnlyMismatches,pendingImplementation:comparison.pendingImplementationCases,pendingPrimary:comparison.differences.filter(d=>d.pendingImplementation&&manifest.cases.find(c=>c.id===d.id)?.primary).length,pendingSupporting:comparison.differences.filter(d=>d.pendingImplementation&&!manifest.cases.find(c=>c.id===d.id)?.primary).length,pass:comparison.pass},frameworkTests:tests,checkedAt:new Date().toISOString(),pending:['PHP Admission #42 and supporting implementation parity; retain real route-not-found/mismatches','MySQL lifecycle/locking/concurrency integration #14/#48 is independent; sequential contract checks do not establish race acceptance','No primary endpoint remains; PHP parity/integration pending']};
  writeJson(path.join(root,'reports','admission-status19.json'),status);
  const dir=path.join(root,'evidence','issue19-admission');fs.mkdirSync(dir,{recursive:true});
  const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
  for(const target of ['java','local'])for(const [key,value]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/token|secret|password/i.test(key))secrets.push(value);
  const files=['admission-status19.json','admission-local-exit19.json','framework-tests.json','framework-tests.tap','comparison19-admission.json',...['java','local'].flatMap(t=>[`${t}-admission-fixture-verification.json`,`${t}-admission.json`,`${t}-admission-db19.json`,`${t}-admission-acceptance19.json`])];
  for(const name of files){const content=fs.readFileSync(path.join(root,'reports',name),'utf8');if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content)||secrets.some(s=>typeof s==='string'&&s.length>=8&&content.includes(s)))throw new Error(`Private data in ${name}`);fs.writeFileSync(path.join(dir,name),content);}
  const lines=['# Issue #19 — Admission execution','',`Assembled ${status.checkedAt} (UTC); Java pin \`${baseline.commit}\`.`,
    '',`**8 primary endpoints, ${status.cases} cases (${status.primaryCases} primary + ${status.cases-status.primaryCases} supporting Bed calls)**. Current all-part audit: **49/49 primary endpoints prepared**; this module contributes eight. Full #19 complete: false.`,
    '','| Target | Cases | Assertions | Failed | Runtime failures | DB matches |','|---|---:|---:|---:|---:|---:|',...rows.map(r=>`| ${r.target} | ${r.responses} | ${r.assertions} | ${r.assertionFailures} | ${r.runtimeFailures} | ${r.dbPassed}/${r.dbTotal} |`),
    '',`Harness **${tests.tests} tests / ${tests.failed} failures**. Java verified: **${status.javaVerified}**. PHP parity: **${status.phpParityPassed}**. Both captures are complete live HTTP with zero transport errors/redactions.`,
    '',`Strict comparison: ${status.comparison.mismatches}/${status.comparison.compared} mismatches; ${status.comparison.pendingImplementation} route-not-found/pending; ${status.comparison.headerOnly} header-only.`,
    `Pending breakdown: ${status.comparison.pendingPrimary} Admission #42 cases; ${status.comparison.pendingSupporting} supporting Bed #24 calls.`,
    '- Missing PHP routes remain failures/pending. Anonymous auth/header differences are kept. Unchanged fixture DB matches do not establish implementation guard/rollback acceptance.',
    '','## Checked against Java','',
    '- [x] Eight endpoints: success/negative plus eight roles (including real DB-backed NURSE) and anonymous; exact unwrapped DTO/List, numeric/null/date and nested mappings.',
    '- [x] Patient/MedicalRecord/bed existence and guard precedence; MR COMPLETED, unique MR 409, unavailable beds, discharge date validation, no added ownership/conclusion rule.',
    '- [x] All 16 state transitions, three allowed edges, no-op/terminal rejections; atomic bed occupancy/release and unchanged failed state.',
    '- [x] PENDING create does not reserve bed, same bed shared by pending requests, occupied admit blocked, cancellation releases OCCUPIED only.',
    '- [x] Real Bed caller changes price after admission; discharge uses current price, leap-year two-day/one-day/zero-price charges and overwrites a prefilled discharge date.',
    '- [x] Vital create only ADMITTED; edits allowed PENDING/ADMITTED/CANCELLED and rejected DISCHARGED; NURSE/DOCTOR callers, zero/negative values, untrimmed/unstructured BP, exact constraints and DB rollback.',
    '- [x] Oracle DATE timestamp persistence relation checked independently; no MR/APT version, billing or invoice side effects.',
    '- [x] Endpoint → case → #42 matrix; supporting Bed #24 calls separate; original #18 framework retained.',
    '- [ ] PHP #42 parity and MySQL concurrency/lifecycle #14/#48.',
    '- [x] All 49 primary endpoint contracts prepared.',
    '','## Runtime observations and replay integrity','',
    '- Repository List queries have no ORDER BY. PM assertions check exact membership/count, not invented insertion order. The comparator preserves actual array order and reports any cross-target ordering difference.',
    '- ADMISSION_RECORD.RECORD_DATE is Oracle DATE. Create response retains the in-memory fractional LocalDateTime, later reads/edits retain its original whole second with no fraction. Explicit comparison bindings enforce this relation; each response still preserves its own fraction precision.',
    '- BP length 21 has no DTO size constraint and reaches ORA-12899 generic 500 for create/edit; no Java/schema/validation change is made.',
    '- Exploratory runs exposed ordering assumptions and an escape error in the new collection guard. These were corrected and the guard was tested. Only the final complete replay with zero Java runtime/assertion failures is exported as acceptance.',
    '','Sources, replay and limits: [ADMISSION19.md](../../ADMISSION19.md). Matrix: [ADMISSION_MATRIX19.md](../../ADMISSION_MATRIX19.md).',
    '','Draft source/evidence synchronized into feat/19-contract-test working tree/index. main remains e186612. No commit/push/PR. Private runtime/env, uploads, dependencies and raw logs excluded.',''];
  fs.writeFileSync(path.join(dir,'STATUS.md'),lines.join('\n'));console.log(`Exported ${files.length} sanitized Admission evidence files; Java verified=${status.javaVerified}; PHP parity=${status.phpParityPassed}.`);return status;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','status-admission19.mjs')){try{if(!statusAdmission19().phpParityPassed)process.exitCode=1;}catch(e){console.error(`Admission status: ${e.message}`);process.exitCode=1;}}
