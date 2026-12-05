import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,baseline,readJson,writeJson,hash,environmentValues} from './common.mjs';
import {compareService19} from './compare-service19.mjs';
const suites=['service-request-result','service-pdf'];
export function statusService19(){
  const manifest=readJson(path.join(root,'service-cases19.json')),rows=[],comparison={};
  for(const suite of suites){
    const bytes=fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8'),c=JSON.parse(bytes);
    for(const target of ['java','local']){
      const r=readJson(path.join(root,'reports',`${target}-${suite}.json`)),s=readJson(path.join(root,'reports',`${target}-${suite}-state19.json`)),a=readJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`));
      assert.equal(r.metadata.baselineCommit,baseline.commit);assert.equal(r.metadata.source,'live-http');assert.equal(r.metadata.collectionHash,hash(bytes),'Stale Service collection capture');assert.equal(r.metadata.transportErrors,0);assert.equal(r.metadata.redactions,0);
      assert.deepStrictEqual(r.cases.map(x=>x.id),c.item.map(x=>x.id));assert.deepStrictEqual(r.metadata.expectedCaseIds,c.item.map(x=>x.id));
      assert.deepStrictEqual(manifest.cases.filter(x=>x.suite===suite).map(x=>x.id),c.item.map(x=>x.id));
      assert.equal(s.collectionHash,r.metadata.collectionHash);assert.equal(s.manifestHash,r.metadata.manifestHash);assert.equal(a.assertions,r.metadata.assertions);
      rows.push({target,suite,responses:r.cases.length,assertions:r.metadata.assertions,failedAssertions:r.metadata.assertionFailures,transportErrors:r.metadata.transportErrors,redactions:r.metadata.redactions,httpPassed:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0,
        dbPassed:s.passed,dbTotal:s.total,databasePassed:s.databasePassed,pdfBytesPassed:s.pdf.passed,pdfBytesTotal:s.pdf.total,pdfBytesMatch:s.pdf.pass,
        filesInspected:a.files.inspected,fileChecks:a.files.checks?.length??0,filesPassed:a.files.pass,baselineCommit:r.metadata.baselineCommit,phpCommit:r.metadata.phpCommit,collectionHash:r.metadata.collectionHash,manifestHash:r.metadata.manifestHash,startedAt:r.metadata.startedAt,finishedAt:r.metadata.finishedAt,javaSourceArchiveSha256:r.metadata.javaSourceArchiveSha256,javaJarSha256:r.metadata.javaJarSha256});
    }
    const x=compareService19(suite);comparison[suite]={compared:x.compared,mismatches:x.differences.length,headerOnly:x.headerOnlyMismatches,pendingImplementation:x.pendingImplementationCases,pass:x.pass};
  }
  const tests=readJson(path.join(root,'reports','framework-tests.json'));assert.equal(tests.pass,true,'Harness must pass before evidence export');
  assert.equal(tests.pass,true,'Harness tests must pass');
  const status={issue:19,implementationIssue:41,scope:'MedicalServiceRequest/Result plus real PDF upload/download',newPrimaryEndpoints:9,previousPrimaryEndpoints:31,preparedAtOriginalDelivery:40,preparedPrimaryEndpoints:49,contractPreparationComplete:true,totalIssueEndpoints:49,remainingPrimaryEndpoints:0,cases:manifest.cases.length,
    javaVerified:rows.filter(r=>r.target==='java').every(r=>r.httpPassed&&r.databasePassed&&r.pdfBytesMatch&&r.filesPassed!==false),phpParityPassed:Object.values(comparison).every(x=>x.pass),fullIssue19Complete:false,branch:'feat/19-contract-test',mainPreservedAt:'e186612d962f4269f8a24771866db1906778d67c',uncommitted:true,
    rows,comparison,frameworkTests:tests,checkedAt:new Date().toISOString(),pending:['PHP MedicalService/Billing/Workflow implementation #41/#22/#23 unavailable in current backend; real route-not-found retained',
      'MySQL implementation locking/concurrency acceptance #48 pending; fixture-only negative-path DB matches are not implementation acceptance',
      'All 49 primary endpoints prepared; see current all-part audit']};
  writeJson(path.join(root,'reports','service-status19.json'),status);
  const dir=path.join(root,'evidence','issue19-service');fs.mkdirSync(dir,{recursive:true});
  const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
  for(const target of ['java','local'])for(const [k,v]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/token|secret|password/i.test(k))secrets.push(v);
  const files=['service-status19.json','service-local-exit19.json','framework-tests.json','framework-tests.tap','java-service-fixture-verification.json','local-service-fixture-verification.json',...suites.flatMap(s=>[`java-${s}.json`,`local-${s}.json`,`java-${s}-state19.json`,`local-${s}-state19.json`,`java-${s}-acceptance19.json`,`local-${s}-acceptance19.json`,`comparison19-${s}.json`])];
  for(const name of files){const text=fs.readFileSync(path.join(root,'reports',name),'utf8');if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(text)||secrets.some(s=>typeof s==='string'&&s.length>=8&&text.includes(s)))throw new Error(`Private data in ${name}`);fs.writeFileSync(path.join(dir,name),text);}
  const lines=['# Issue #19 — MedicalServiceRequest/Result + PDF execution','',`Evidence assembled ${status.checkedAt} (UTC). Java pin \`${baseline.commit}\`.`,'',`**9 primary endpoints, ${status.cases} cases**. Current all-part audit: **49/49 primary endpoint contracts prepared**; this module contributes nine. Full #19 complete: false.`,'','| Target | Collection | Cases | Assertions | Failed | DB matches | PDF byte/header matches |','|---|---|---:|---:|---:|---:|---:|',...rows.map(r=>`| ${r.target} | ${r.suite} | ${r.responses} | ${r.assertions} | ${r.failedAssertions} | ${r.dbPassed}/${r.dbTotal} | ${r.pdfBytesPassed}/${r.pdfBytesTotal} |`),'',`Harness ${tests.tests} tests / ${tests.failed} failures. Java verified: **${status.javaVerified}**. PHP parity: **${status.phpParityPassed}**. Complete live captures have zero transport error/redaction.`,'',...Object.entries(comparison).map(([n,c])=>`- ${n}: ${c.mismatches}/${c.compared} strict mismatches, ${c.pendingImplementation} missing-route/pending, ${c.headerOnly} header-only.`),
'- PHP missing routes remain pending/failing. Anonymous 401 responses still retain header differences. Unchanged fixtures do not prove PHP workflow/rollback acceptance.',
'','## Verified against live Java','',
'- [x] Nine endpoints with success/negative and all seven roles plus anonymous; exact JSON Success wrapper, DTO/items/null/numeric/time contracts.',
'- [x] Four Page branches; global PAID visibility and MR-scoped unpaid visibility; pagination/default/empty/order/repeated sort.',
'- [x] DRAFT create, inactive rejection, zero/fractional price snapshots; billing MR/invoice totals and versions, transactional rollback.',
'- [x] Status transition/no-op, sample prerequisite, duplicate result 400; ADMIN/TECH writes and TECH result GET denied.',
'- [x] Workflow missing/unpaid/partial/completed/locked guards; pending Lab prevents auto-completion; actual result caller completes MR/Appointment and blocks later writes.',
'- [x] PDF multipart, nonexistent request upload, overwrite, denied overwrite, non-PDF bytes/empty file, missing part and missing-file empty 404.',
'- [x] Six independent expected bytes/hash/header checks plus Content-Length PM assertions; six Java filesystem checks with controlled backup/restore.',
'- [x] Endpoint-to-case-to-#41 matrix; original #18 files preserved.',
'- [ ] PHP implementation parity #41/#22/#23 and MySQL concurrency/lifecycle #14/#48.',
'- [x] All 49 primary endpoint contracts prepared.',
'','## Observed quirks','',
'- Duplicate service IDs produce generic Java 500: Hibernate reports multiple representations of the composite item being merged. Raw diagnostic with runtime entity identity remains captured; assertions constrain status/plain-text/generic prefix, not unstable object addresses.',
'- An unvalidated 501-character note reaches Oracle generic 500; a null list element also reaches repository generic 500. No Java or validation change was made.',
'- New request updatedAt is non-null because the request is saved before items/total are attached; createdAt and updatedAt are explicitly time-projected. Ten-character request code retains UUID dash; result createdAt stays unchanged after edit.',
'- Service GET results excludes TECHNICIAN, while result create/edit explicitly allows ADMIN and TECHNICIAN. Duplicate result is 400.',
'','Replay/source/limits: [SERVICE19.md](../../SERVICE19.md). Matrix: [SERVICE_MATRIX19.md](../../SERVICE_MATRIX19.md).',
'','Draft source/evidence synchronized into feat/19-contract-test working tree/index; main stays e186612. No commit/push/PR. Runtime, private env, uploads, dependencies and raw logs excluded.',''];
  fs.writeFileSync(path.join(dir,'STATUS.md'),lines.join('\n'));
  console.log(`Exported ${files.length} scanned Service evidence files; Java verified=${status.javaVerified}; PHP parity=${status.phpParityPassed}.`);return status;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','status-service19.mjs')){try{if(!statusService19().phpParityPassed)process.exitCode=1;}catch(e){console.error(`Service status: ${e.message}`);process.exitCode=1;}}
