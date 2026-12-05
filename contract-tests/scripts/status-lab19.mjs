import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,baseline,readJson,writeJson,hash,environmentValues} from './common.mjs';
import {compareLab19} from './compare-lab19.mjs';
const suites=['lab-request-result','lab-pdf'];
export function statusLab19(){
  const manifest=readJson(path.join(root,'lab-cases19.json')),rows=[],comparison={};
  for(const suite of suites){
    const bytes=fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8'),c=JSON.parse(bytes);
    for(const target of ['java','local']){
      const r=readJson(path.join(root,'reports',`${target}-${suite}.json`)),s=readJson(path.join(root,'reports',`${target}-${suite}-state19.json`)),a=readJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`));
      assert.equal(r.metadata.baselineCommit,baseline.commit);assert.equal(r.metadata.source,'live-http');assert.equal(r.metadata.collectionHash,hash(bytes),'Stale Lab collection capture');assert.equal(r.metadata.transportErrors,0);assert.equal(r.metadata.redactions,0);
      assert.deepStrictEqual(r.cases.map(x=>x.id),c.item.map(x=>x.id));assert.deepStrictEqual(r.metadata.expectedCaseIds,c.item.map(x=>x.id));
      assert.deepStrictEqual(manifest.cases.filter(x=>x.suite===suite).map(x=>x.id),c.item.map(x=>x.id));
      assert.equal(s.collectionHash,r.metadata.collectionHash);assert.equal(s.manifestHash,r.metadata.manifestHash);assert.equal(a.assertions,r.metadata.assertions);
      rows.push({target,suite,responses:r.cases.length,assertions:r.metadata.assertions,failedAssertions:r.metadata.assertionFailures,transportErrors:r.metadata.transportErrors,redactions:r.metadata.redactions,httpPassed:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0,
        dbPassed:s.passed,dbTotal:s.total,databasePassed:s.databasePassed,pdfBytesPassed:s.pdf.passed,pdfBytesTotal:s.pdf.total,pdfBytesMatch:s.pdf.pass,
        filesInspected:a.files.inspected,fileChecks:a.files.checks?.length??0,filesPassed:a.files.pass,baselineCommit:r.metadata.baselineCommit,phpCommit:r.metadata.phpCommit,collectionHash:r.metadata.collectionHash,manifestHash:r.metadata.manifestHash,startedAt:r.metadata.startedAt,finishedAt:r.metadata.finishedAt,javaSourceArchiveSha256:r.metadata.javaSourceArchiveSha256,javaJarSha256:r.metadata.javaJarSha256});
    }
    const x=compareLab19(suite);comparison[suite]={compared:x.compared,mismatches:x.differences.length,headerOnly:x.headerOnlyMismatches,pendingImplementation:x.pendingImplementationCases,pass:x.pass};
  }
  const tests=readJson(path.join(root,'reports','framework-tests.json'));assert.equal(tests.pass,true,'Harness must pass before evidence export');
  const status={issue:19,implementationIssue:40,scope:'LabTestRequest/Result plus real PDF upload/download',newPrimaryEndpoints:10,previousPrimaryEndpoints:21,preparedAtOriginalDelivery:31,preparedPrimaryEndpoints:49,contractPreparationComplete:true,totalIssueEndpoints:49,remainingPrimaryEndpoints:0,cases:manifest.cases.length,
    javaVerified:rows.filter(r=>r.target==='java').every(r=>r.httpPassed&&r.databasePassed&&r.pdfBytesMatch&&r.filesPassed!==false),phpParityPassed:Object.values(comparison).every(x=>x.pass),fullIssue19Complete:false,branch:'feat/19-contract-test',mainPreservedAt:'e186612d962f4269f8a24771866db1906778d67c',uncommitted:true,
    rows,comparison,frameworkTests:tests,checkedAt:new Date().toISOString(),pending:['PHP Lab/Billing/Workflow implementation #40/#22/#23 unavailable in current backend; real route-not-found retained',
      'MySQL implementation locking/concurrency acceptance #48 pending; fixture-only negative-path DB matches are not implementation acceptance',
      'All 49 primary endpoints prepared; see current all-part audit']};
  writeJson(path.join(root,'reports','lab-status19.json'),status);
  const dir=path.join(root,'evidence','issue19-lab');fs.mkdirSync(dir,{recursive:true});
  const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
  for(const target of ['java','local'])for(const [k,v]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/token|secret|password/i.test(k))secrets.push(v);
  const files=['lab-status19.json','lab-local-exit19.json','lab-pdf-final-exit19.json','framework-tests.json','framework-tests.tap','java-lab-fixture-verification.json','local-lab-fixture-verification.json',...suites.flatMap(s=>[`java-${s}.json`,`local-${s}.json`,`java-${s}-state19.json`,`local-${s}-state19.json`,`java-${s}-acceptance19.json`,`local-${s}-acceptance19.json`,`comparison19-${s}.json`])];
  for(const name of files){const text=fs.readFileSync(path.join(root,'reports',name),'utf8');if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(text)||secrets.some(s=>typeof s==='string'&&s.length>=8&&text.includes(s)))throw new Error(`Private data in ${name}`);fs.writeFileSync(path.join(dir,name),text);}
  const lines=['# Issue #19 — LabTestRequest/Result + PDF execution','',`Evidence assembled ${status.checkedAt} (UTC). Java pin \`${baseline.commit}\`.`,
    '',`**10 primary endpoints, ${status.cases} cases**. Current all-part audit: **49/49 primary endpoint contracts prepared**; this module contributes ten. Full #19 complete: false.`,
    '','| Target | Collection | Cases | Assertions | Failed | DB matches | PDF byte matches |','|---|---|---:|---:|---:|---:|---:|',...rows.map(r=>`| ${r.target} | ${r.suite} | ${r.responses} | ${r.assertions} | ${r.failedAssertions} | ${r.dbPassed}/${r.dbTotal} | ${r.pdfBytesPassed}/${r.pdfBytesTotal} |`),
    '',`Harness ${tests.tests} tests / ${tests.failed} failures. Java expected verified: **${status.javaVerified}**. PHP parity: **${status.phpParityPassed}**. All captures are complete live HTTP, with zero transport error/redaction.`,
    '',...Object.entries(comparison).map(([n,c])=>`- ${n}: ${c.mismatches}/${c.compared} strict mismatches, ${c.pendingImplementation} missing-route/pending, ${c.headerOnly} header-only.`),
    '- PHP is missing Lab routes; anonymous JWT guards still return 401. Route-not-found JSON and header mismatches are retained as failures, not normalized into pass.',
    '- PHP unchanged-fixture DB matches and a missing-route download are not proof of successful guard/rollback/file handling.',
    '','## Checked against actual Java','',
    '- [x] All 10 API success/negative/7-role/anonymous cases, exact Success wrapper, request/items/result field sets, null/numeric/time types.',
    '- [x] Four Page branches with global PAID-only and MR-scoped unpaid visibility; separate List endpoint, empty/default/beyond/negative page, repeated sorting and deterministic order.',
    '- [x] DRAFT creation, inactive/zero/decimal snapshot prices, missing/duplicate/null item and oversized note rollback; MR/invoice total/version readback.',
    '- [x] NOT_COLLECTED → SAMPLE_COLLECTED → RESULT_AVAILABLE; same-state no-op; only manual SAMPLE_COLLECTED; duplicate result 409, not the MedicalService 400 behavior.',
    '- [x] Result edit permitted while IN_PROGRESS/PAID and other service pending; resultDate unchanged after edit; missing/unpaid/partial/locked guards; auto-completion changes MR/Appointment versions and blocks later edit/replay.',
    '- [x] Real PDF upload/download for existing and nonexistent request ID, overwrite A→B, denied overwrite leaves A, non-PDF bytes and empty file accepted per source, required part failure, missing file 404 empty.',
    '- [x] PDF Content-Type, exact Content-Disposition filename, exact Content-Length, all six actual download base64/byte-count/SHA-256 values independently checked against fixtures.',
    '- [x] Six Java filesystem checks before restore, six explicitly managed paths only, backup/restore of preexisting bytes, no unrelated file deletion; PDF endpoints do not change DB rows.',
    '- [x] Endpoint → case → implementation #40 matrix; original #18 framework unchanged.',
    '- [ ] PHP implementation/integration and MySQL lock/race acceptance #40/#22/#23/#48.',
    '- [x] All 49 primary endpoint contracts prepared; PHP integration remains pending.',
    '','## Observed baseline quirks and replay integrity','',
    '- Oversized note has no DTO @Size; on this pinned Java/Oracle runtime, 501 characters cause ORA-12899 through generic 500, not a validation map or generic DataIntegrity 400. Source: LabTestRequestServiceImpl.java:83–84, LabTestRequest.java:45–46, GlobalExceptionHandler.java:71–74. Expected follows live baseline.',
    '- A null list element is not Bean-validated and reaches repository generic 500; no extra per-element @NotNull was added.',
    '- First PHP JSON process exited natively before producing a capture. It was replayed separately and completed all 147 responses; initial and final exit codes are kept. No incomplete run was exported as acceptance.',
    '- PDF final replay includes exact Content-Length checks on both targets. Byte and file tests are separate from text-only PM assertions; matching corrupt captures would still fail expected fixture hashes.',
    '','Replay, sources, scope and filesystem policy: [LAB19.md](../../LAB19.md). Matrix: [LAB_MATRIX19.md](../../LAB_MATRIX19.md).',
    '','Draft source and inspected evidence are synchronized into feat/19-contract-test working tree/index; main stays e186612. No commit/push/PR. Private runtime/env/node_modules/raw logs are excluded.',''];
  fs.writeFileSync(path.join(dir,'STATUS.md'),lines.join('\n'));
  console.log(`Exported ${files.length} scanned Lab evidence files; Java verified=${status.javaVerified}; PHP parity=${status.phpParityPassed}.`);return status;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','status-lab19.mjs')){try{if(!statusLab19().phpParityPassed)process.exitCode=1;}catch(e){console.error(`Lab status: ${e.message}`);process.exitCode=1;}}
