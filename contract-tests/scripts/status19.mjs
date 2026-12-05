import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,runtime,baseline,hash,readJson,writeJson,environmentValues} from './common.mjs';
import {compare19} from './compare19.mjs';
const suites=['scheduling','appointment'];

export function status19() {
  const manifest=readJson(path.join(root,'scheduling-appointment-cases.json'));
  const rows=[],comparisons={};
  for(const suite of suites) {
    const collectionText=fs.readFileSync(path.join(root,'collections',`${suite}.postman_collection.json`),'utf8');
    const collection=JSON.parse(collectionText);
    for(const target of ['java','local']) {
      const r=readJson(path.join(root,'reports',`${target}-${suite}.json`));
      const db=readJson(path.join(root,'reports',`${target}-${suite}-state19.json`));
      assert.equal(r.metadata.collectionHash,hash(collectionText),`Stale ${target}/${suite} capture`);
      assert.equal(r.metadata.baselineCommit,baseline.commit);
      assert.equal(r.metadata.source,'live-http');
      assert.equal(r.metadata.transportErrors,0,'Transport errors must not be claimed as completed execution');
      assert.equal(r.metadata.redactions,0,'Redacted capture cannot establish parity');
      assert.deepStrictEqual(r.metadata.expectedCaseIds,collection.item.map(c=>c.id));
      assert.deepStrictEqual(r.cases.map(c=>c.id),collection.item.map(c=>c.id));
      writeJson(path.join(root,'reports',`${target}-${suite}-acceptance19.json`),{
        target,suite,baselineCommit:r.metadata.baselineCommit,collectionHash:r.metadata.collectionHash,manifestHash:r.metadata.manifestHash,
        source:'live-http-and-database',responses:r.cases.length,assertions:r.metadata.assertions,assertionFailures:r.metadata.assertionFailures,
        httpPassed:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0,databasePassed:db.pass,
        pass:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0&&db.pass,databaseCheckedAt:db.checkedAt,
      });
      rows.push({target,suite,responses:r.cases.length,assertions:r.metadata.assertions,assertionFailures:r.metadata.assertionFailures,
        httpPassed:r.metadata.runtimeFailures===0&&r.metadata.assertionFailures===0,databasePassed:db.pass,dbPassed:db.passed,dbChecks:db.checks.length,
        failedCases:[...new Set(r.failures.map(f=>f.id))],baselineCommit:r.metadata.baselineCommit,phpCommit:r.metadata.phpCommit,collectionHash:r.metadata.collectionHash,
        manifestHash:r.metadata.manifestHash,startedAt:r.metadata.startedAt,finishedAt:r.metadata.finishedAt,javaSourceArchiveSha256:r.metadata.javaSourceArchiveSha256,javaJarSha256:r.metadata.javaJarSha256});
    }
    comparisons[suite]=compare19(suite);
  }
  const tests=readJson(path.join(root,'reports','framework-tests.json'));assert.equal(tests.pass,true,'Harness must pass before export');
  const status={issue:19,scope:'Scheduling/Appointment only',requestedEndpoints:15,preparedPrimaryEndpoints:49,contractPreparationComplete:true,totalIssueEndpoints:49,remainingIssueEndpoints:0,
    baselineCommit:baseline.commit,cases:manifest.cases.length,expectedVerifiedOnJava:rows.filter(r=>r.target==='java').every(r=>r.httpPassed&&r.databasePassed),
    phpParityPassed:Object.values(comparisons).every(c=>c.pass),fullIssue19Complete:false,concurrencyExpiryAccepted:false,rows,
    comparison:Object.fromEntries(Object.entries(comparisons).map(([name,c])=>[name,{compared:c.compared,mismatches:c.differences.length,headerOnly:c.headerOnlyMismatches,payloadOrStatus:c.payloadOrStatusMismatches,pass:c.pass}])),
    frameworkTests:tests,checkedAt:new Date().toISOString(),notes:[
      'main remains unchanged; work is a local draft; no commit/push/PR',
      'Each collection uses #18 seed/reset/env/runner plus additive #19 rows with declared-value readback',
      'PHP Payment MR/PR dependency #44 is absent on main; record actual 500 and DB failures',
      'CORS headers, fractional precision, exact messages and import behavior remain strict mismatches',
      'All 49 primary contracts are prepared; concurrency/version/expiry integration acceptance stays #14/#46/#48',
    ]};
  writeJson(path.join(root,'reports','issue19-status.json'),status);
  const out=path.join(root,'evidence','issue19');fs.mkdirSync(out,{recursive:true});
  const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
  for(const target of ['java','local'])for(const [key,value]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/token|secret|password/i.test(key))secrets.push(value);
  const files=['framework-tests.json','framework-tests.tap','issue19-status.json',...suites.flatMap(s=>[
    `java-${s}.json`,`local-${s}.json`,`java-${s}-state19.json`,`local-${s}-state19.json`,`java-${s}-acceptance19.json`,`local-${s}-acceptance19.json`,`comparison19-${s}.json`,
  ]),'java-scheduling-appointment-fixture-verification.json','local-scheduling-appointment-fixture-verification.json'];
  if(fs.existsSync(path.join(root,'reports','issue19-exit-codes.json')))files.push('issue19-exit-codes.json');
  for(const name of files) {
    const content=fs.readFileSync(path.join(root,'reports',name),'utf8');
    if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content)||secrets.some(s=>typeof s==='string'&&s.length>=8&&content.includes(s)))throw new Error(`Private data in ${name}`);
    fs.writeFileSync(path.join(out,name),content);
  }
  const lines=['# #19 Scheduling / Appointment — actual execution status','',
    `Captured at ${status.checkedAt} (UTC). Java baseline \`${baseline.commit}\`.`,
    '',`Scope: **15/49 endpoints, ${status.cases} cases**. Full issue #19 complete: **false**.`,
    'Main unchanged; work retained under .drafts/issue-19/. No commit, push or PR.',
    '','| Target | Collection | Responses | Assertions | Failed assertions | DB checks passed |','|---|---|---:|---:|---:|---:|',
    ...rows.map(r=>`| ${r.target} | ${r.suite} | ${r.responses} | ${r.assertions} | ${r.assertionFailures} | ${r.dbPassed}/${r.dbChecks} |`),
    '',`Framework: **${tests.tests} tests, ${tests.failed} failures** (${tests.pass?'PASS':'FAIL'}). This is harness validation, separate from live Java/PHP.`,
    '','## Strict comparison','',
    ...Object.entries(status.comparison).map(([n,c])=>`- ${n}: ${c.mismatches}/${c.compared} strict mismatches; ${c.headerOnly} header-only; ${c.payloadOrStatus} with payload/status/normalization differences. ${c.pass?'PASS':'FAIL'}.`),
    '','Header-only differences are still failures; they are retained in the full reports. No business differences are normalized away.',
    '','## Findings and owners','',
    '- Shared/CI owner (#47): PHP emits access-control-allow-origin: * where this Java baseline does not emit it for these requests; inspect meaningful headers, not assertion counts alone.',
    '- Shared JavaDate + Scheduling/Appointment owners (#11/#12/#13): fixed-fixture and generated fractional precision, updatedAt timing and parameter-conversion messages differ. Capture preserves both values.',
    '- Scheduling (#11): inline-string date workbooks accepted by Java are rejected as invalid dates by PHP; numeric Excel date reaches CHECK. Corrupt input returns PHP 201 empty import, Java 400. Do not claim data import success on either side.',
    '- Appointment (#13): wrong-amount text renders expected BigDecimal differently (150000 on the Oracle fixture, 150000.00 on PHP). Keep exact text, do not trim decimals to pass.',
    '- Payment (#44), then Appointment (#13): MR/PR dispatch returns real Java results; PHP returns 500 because PaymentRecordService is absent. Pending integration, not a mock pass. MR/PR DB failures are recorded.',
    '','## Acceptance checklist','',
    `- [${status.expectedVerifiedOnJava?'x':' '}] Requested 15 endpoints have executable success/negative/role/state cases, with explicit quirk exceptions.`,
    `- [${status.expectedVerifiedOnJava?'x':' '}] Java live baseline executed before PHP; expected assertions verified on Java.`,
    '- [x] Original #18 framework/env/reset/fixture retained; #19 extensions use separate files.',
    '- [x] Endpoint → case → implementation issue matrix provided.',
    '- [x] Real DB readback checks slots/queue/version/payment/transactions/rollback; no concurrency claim.',
    `- [${status.phpParityPassed?'x':' '}] PHP matches Java contract (currently mismatches/pending dependencies).`,
    '- [ ] MySQL concurrent race/stale version and real expiry scheduler acceptance (#14/#46/#48).',
    '- [x] All 49 primary endpoint contracts prepared; PHP parity/integration still pending.',
    '','Replay commands and normalization policy: [ISSUE19.md](../../ISSUE19.md).',
    'Evidence is response-only and scanned for private env values/tokens. Private .runtime/env, request headers and raw application logs are excluded.',''];
  fs.writeFileSync(path.join(out,'STATUS.md'),lines.join('\n'));
  console.log(`Exported ${files.length} scanned #19 evidence files; Java expected verified=${status.expectedVerifiedOnJava}; PHP parity=${status.phpParityPassed}.`);
  return status;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','status19.mjs')) {
  try {const s=status19();if(!s.phpParityPassed)process.exitCode=1;}catch(error){console.error(`Status19 failed: ${error.message}`);process.exitCode=1;}
}
