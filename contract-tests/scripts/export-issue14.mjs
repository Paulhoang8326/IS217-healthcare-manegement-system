import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root, runtime, baseline, readJson, writeJson, hash, environmentValues} from './common.mjs';
import {compare19} from './compare19.mjs';

const input=path.join(root,'reports','issue14'), output=path.join(root,'evidence','issue14');
const execution=readJson(path.join(input,'execution.json'));
assert.equal(execution.complete,true,'Do not export an incomplete API execution');
assert.equal(execution.baselineCommit,baseline.commit);
assert.equal(execution.runs.length,4);
if(execution.backendDiffAfterSha256)assert.equal(execution.backendDiffAfterSha256,execution.backendDiffSha256,'Backend changed during capture');
const manifest=readJson(path.join(input,'scheduling-appointment-cases.json'));
assert.equal(manifest.endpoints.length,15);
const files=['execution.json','scheduling-appointment-cases.json'];
const findings=[];
for(const suite of ['scheduling','appointment']) {
  const collection=`${suite}.postman_collection.json`;
  const text=fs.readFileSync(path.join(input,collection),'utf8');
  const expected=JSON.parse(text).item.map(item=>item.id);
  files.push(collection,`comparison19-${suite}.json`);
  const current=compare19(suite);
  const stored=readJson(path.join(input,`comparison19-${suite}.json`));
  assert.deepEqual(current,stored,'Comparison changed since capture');
  for(const target of ['java','local']) {
    const report=readJson(path.join(input,`${target}-${suite}.json`));
    const db=readJson(path.join(input,`${target}-${suite}-state19.json`));
    assert.equal(report.metadata.source,'live-http');
    assert.equal(report.metadata.collectionHash,hash(text));
    assert.equal(report.metadata.baselineCommit,baseline.commit);
    assert.equal(report.metadata.transportErrors,0);
    assert.equal(report.metadata.redactions,0);
    assert.deepEqual(report.metadata.expectedCaseIds,expected);
    assert.deepEqual(report.cases.map(c=>c.id),expected);
    assert.equal(db.collectionHash,report.metadata.collectionHash);
    assert.equal(db.manifestHash,report.metadata.manifestHash);
    assert.ok(Date.parse(report.metadata.startedAt)>=Date.parse(execution.startedAt));
    if(target==='java') {
      assert.equal(report.metadata.assertionFailures,0);
      assert.equal(report.metadata.runtimeFailures,0);
      assert.equal(db.pass,true);
    }
    files.push(`${target}-${suite}.json`,`${target}-${suite}-state19.json`,`${target}-${suite}-acceptance19.json`,`${target}-scheduling-appointment-fixture-verification.json`);
  }
  const java=readJson(path.join(input,`java-${suite}.json`));
  const php=readJson(path.join(input,`local-${suite}.json`));
  for(const difference of stored.differences) {
    const owner=difference.headerOnly?'Shared / #47'
      :difference.id.includes('-147-')?'Scheduling / #11'
      :difference.id.includes('wrong-amount')?'Appointment / #13'
      :'Shared date/parameter handling + #11/#12/#13';
    const response=report=>report.cases.find(c=>c.id===difference.id).response;
    findings.push({suite,id:difference.id,owner,resolution:'open-owner-handoff',headerOnly:difference.headerOnly,
      statusDifference:difference.statusDifference,headerDifferences:difference.headerDifferences,payloadDifferences:difference.payloadDifferences,
      ...(!difference.headerOnly?{java:response(java),php:response(php)}:{})});
  }
}
const checkFiles=fs.readdirSync(input).filter(n=>/^checks(?:-.+)?\.json$/.test(n));
const byName=new Map();
for(const name of checkFiles)for(const check of readJson(path.join(input,name)).checks) {
  if(!byName.has(check.name)||Date.parse(byName.get(check.name).finishedAt)<Date.parse(check.finishedAt))byName.set(check.name,check);
}
for(const name of ['concurrency','modules','shared','payment','pint','phpstan','schedule']) {
  assert.ok(byName.has(name),`Missing actual ${name} execution`);
  assert.equal(hash(fs.readFileSync(path.join(input,`${name}.log`),'utf8')),byName.get(name).logSha256,`Stale ${name} log`);
  files.push(`${name}.log`);
}
const concurrency=readJson(path.join(input,'concurrency.json'));
const scenarios=['last-slot','same-patient','duplicate-webhook','transaction-conflict','payment-expiry','expiry-payment','payment-cancel','cancel-payment','update-booking','booking-update-stale','rollback-booking'];
assert.equal(concurrency.exitCode,0);
assert.equal(concurrency.cases.length,33);
assert.deepEqual(concurrency.cases.map(c=>`${c.scenario}/${c.iteration}`).sort(),[1,2,3].flatMap(i=>scenarios.map(s=>`${s}/${i}`)).sort());
assert.ok(concurrency.cases.every(c=>c.pass&&c.mysql.startsWith('8.')&&c.isolation==='READ-COMMITTED'&&c.barriers.length===1
  &&new Set([c.observerConnectionId,c.barriers[0].holderConnectionId,c.barriers[0].waiterConnectionId]).size===3));
assert.equal(concurrency.logSha256,byName.get('concurrency').logSha256);
files.push('concurrency.json');
const cors=readJson(path.join(input,'cors.json'));
assert.equal(cors.pass,true);
assert.equal(cors.cases.length,5);
for(const row of cors.cases)assert.deepEqual(row.local,row.java);
assert.equal(cors.backendDiffSha256,execution.backendDiffSha256,'Stale CORS backend capture');
const diagnostic=readJson(path.join(input,'timestamp-width-diagnostic.json'));
for(const row of diagnostic.reports)assert.equal(row.afterCaptureSha256,hash(fs.readFileSync(path.join(input,`java-${row.suite}.json`))),'Stale timestamp diagnostic');
files.push('cors.json','timestamp-width-diagnostic.json');
const expiry={};
for(const target of ['java','local']) {
  expiry[target]=readJson(path.join(input,`${target}-expiry.json`));
  assert.equal(expiry[target].pass,true,`No successful live ${target} expiry execution`);
  assert.equal(expiry[target].baselineCommit,baseline.commit);
  assert.deepEqual(expiry[target].after,expiry[target].repeated);
  files.push(`${target}-expiry.json`);
}
const framework=readJson(path.join(root,'reports','framework-tests.json'));
assert.equal(framework.pass,true);
writeJson(path.join(input,'framework-tests.json'),framework);
files.push('framework-tests.json');
const checks=[...byName.values()];
writeJson(path.join(input,'checks-final.json'),{issue:14,source:'latest-actual-execution-per-check',checks});
files.push('checks-final.json');
const allChecksPass=checks.every(c=>c.pass&&c.exitCode===0);
const status={issue:14,checkedAt:new Date().toISOString(),baselineCommit:baseline.commit,phpCommit:execution.phpCommit,
  backendDiffSha256:execution.backendDiffSha256,backendFrozenDuringCapture:execution.backendDiffAfterSha256===execution.backendDiffSha256,
  endpoints:15,liveJavaPassed:true,apiExecutionComplete:true,phpStrictParityPassed:execution.parityPassed,
  mysqlConcurrencyPassed:true,controlledRaceCases:33,iterations:3,liveExpiryPassed:true,liveCorsPassed:true,
  phpSnapshotRegression:'not-run; PHP module regression and live HTTP are separate',framework,checks,
  ownerHandoff:'documented locally; unresolved; no issue comments/messages sent',
  readyToClose:execution.parityPassed&&allChecksPass,scope:'Scheduling/Appointment only; full 35-controller acceptance remains #48',
  notRun:['sustained stress/load test','Oracle concurrency','production scheduler cadence/provider verification','full #48 acceptance']};
writeJson(path.join(input,'status.json'),status);
writeJson(path.join(input,'findings.json'),{issue:14,count:findings.length,findings});
files.push('status.json','findings.json',...checkFiles);
for(const name of ['modules-warning-attempt.txt','pint-style-attempt.txt','concurrency-schema-attempt.txt','payment-formatter-attempt.txt'])if(fs.existsSync(path.join(input,name)))files.push(name);
fs.mkdirSync(output,{recursive:true});
const secrets=Object.values(readJson(path.join(runtime,'secrets.json')));
for(const target of ['java','local'])for(const [key,value]of Object.entries(environmentValues(readJson(path.join(root,'env',`${target}.json`)))))if(/secret|password|token/i.test(key))secrets.push(value);
for(const name of new Set(files)) {
  const content=fs.readFileSync(path.join(input,name),'utf8');
  if(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content)||secrets.some(s=>typeof s==='string'&&s.length>=8&&content.includes(s)))throw new Error(`Private data in ${name}`);
}
for(const name of new Set(files))fs.copyFileSync(path.join(input,name),path.join(output,name));
const log=name=>fs.readFileSync(path.join(input,`${name}.log`),'utf8').replace(/\x1b\[[0-9;]*m/g,'');
const moduleOk=log('modules').match(/OK \((\d+) tests, (\d+) assertions\)/);
const moduleNotices=log('modules').match(/Tests:\s*(\d+), Assertions:\s*(\d+), PHPUnit Notices:\s*(\d+)/);
const moduleSummary=moduleOk?`${moduleOk[1]} passed (${moduleOk[2]} assertions)`
  :moduleNotices?`${moduleNotices[1]} passed (${moduleNotices[2]} assertions; ${moduleNotices[3]} PHPUnit notices; exit ${byName.get('modules').exitCode})`
  :log('modules').match(/Tests:\s+([^\n]+)/)?.[1]?.trim()??'See modules.log';
const summary=name=>{const m=log(name).match(/OK \((\d+) tests, (\d+) assertions\)/);return m?`${m[1]} tests / ${m[2]} assertions`:`exit ${byName.get(name).exitCode}`;};
const totalMismatch=execution.comparisons.reduce((n,c)=>n+c.mismatches,0);
const driverMismatches=findings.filter(f=>f.id.includes('-147-'));
const timeMismatches=findings.filter(f=>!f.id.includes('-147-')&&f.payloadDifferences?.every(p=>p.endsWith('/fractionDigits')));
const otherMismatches=findings.filter(f=>!driverMismatches.includes(f)&&!timeMismatches.includes(f));
const headerMismatches=findings.filter(f=>f.headerDifferences?.length).length;
const lines=['# Issue #14 — kết quả nghiệm thu','',
  `Ngày 2026-12-11 (Asia/Saigon); export ${status.checkedAt} UTC. **Chưa đủ điều kiện đóng issue.**`,
  '',`Java baseline \`${baseline.commit}\`; PHP checkout \`${execution.phpCommit}\` với bản sửa chưa commit.`,
  `Backend diff SHA256: \`${execution.backendDiffSha256}\`; hash trước/sau capture bằng nhau.`,
  '',`Strict mismatch giảm từ **279 xuống ${totalMismatch}**; expected và normalization giữ nguyên. [Bản trước sửa](../issue14-before-fixes/STATUS.md).`,
  '','## 15 API — HTTP thật + DB readback','',
  '| Target | Collection | Responses | Assertions | Fail | DB pass |','|---|---|---:|---:|---:|---:|',
  ...execution.runs.map(r=>`| ${r.target} | ${r.suite} | ${r.responses} | ${r.assertions} | ${r.assertionFailures} | ${readJson(path.join(input,`${r.target}-${r.suite}-state19.json`)).passed}/${readJson(path.join(input,`${r.target}-${r.suite}-state19.json`)).checks.length} |`),
  '','279 case cho 6 Scheduling + 9 Appointment endpoint. Cùng expected #19, Java chạy trước PHP; không có transport error/redaction.',
  '','| Strict comparison | Mismatch | Chỉ header | Có payload/status |','|---|---:|---:|---:|',
  ...execution.comparisons.map(c=>`| ${c.suite} | ${c.mismatches}/${c.compared} | ${c.headerOnly} | ${c.payloadOrStatus} |`),
  '','Header-only vẫn FAIL. Fractional seconds, null, số tiền, message, thứ tự và raw text bytes giữ nguyên. [findings.json](findings.json) có owner/case và response Java/PHP.',
  '','## Cạnh tranh, job và kiểm tra PHP','',
  '- MySQL 8.0.46 / READ-COMMITTED: **33/33 controlled races, 1.050 assertions**; 11 tình huống × 3 lượt; mỗi ca có hai PHP process/connection và connection quan sát riêng.',
  '- Bao gồm slot cuối, cùng patient khác schedule, payment/expiry và payment/cancel hai thứ tự, duplicate/conflict webhook, update/booking, PUT stale 409 và rollback/booking chờ.',
  '- [concurrency.json](concurrency.json) giữ 33 barrier quan sát SQL bị chặn và state/counter/queue/version/invoice/transaction sau commit/rollback. Không gọi đây là stress test.',
  '- Job thật Java @Scheduled/Oracle và PHP Artisan/MySQL: due rows hết hạn, future/null không đổi, invoice/transaction giữ nguyên, quét lặp không trừ slot hai lần. [Java](java-expiry.json), [PHP](local-expiry.json).',
  `- PHP module tests: **${moduleSummary}**. Đây là regression PHP; test có stub/mock không được dùng làm live parity.`,
  `- Shared: **${summary('shared')}**, exit ${byName.get('shared').exitCode}; [log](shared.log).`,
  `- Payment liên quan: **${summary('payment')}**, exit ${byName.get('payment').exitCode}; [log](payment.log).`,
  '- CORS HTTP Java/PHP: **5/5 pass**, gồm no-Origin, same-origin, cross-origin 401/charset, preflight 200 và reject 403. [cors.json](cors.json).',
  ...checks.filter(c=>['pint','phpstan','schedule'].includes(c.name)).map(c=>`- ${c.name}: **${c.pass?'PASS':'FAIL'}**, exit ${c.exitCode}; [log](${c.name}.log).`),
  `- Framework: **${framework.tests}/${framework.tests} pass**, không thay thế Java/PHP acceptance. PHP snapshot replay: **chưa chạy**.`,
  '','## Đã sửa và mismatch còn lại','',
  '- Excel: nhận inline/shared string date; chỉ dùng XLS/XLSX reader; text giả Excel trả 400, workbook chỉ có header vẫn 201/0 dòng. Giữ capacity=0 CHECK và rollback như Java.',
  '- Amount/query message: decimal không thêm .00 thừa; query conversion giữ annotation @RequestParam đúng Spring. Không thay amount comparison, validation hoặc HTTP status.',
  `- Header/CORS: bỏ wildcard vô điều kiện; echo cross-origin + credentials, preflight 200; auth entry point dùng ISO-8859-1 như servlet. Mismatch header còn ${headerMismatches}/279 case.`,
  '- Timestamp/lifecycle: giữ microsecond trong model/JavaDate, trim số 0 cuối; check-in/start/cancel trả snapshot trước flush, DB vẫn commit timestamp/version mới. Payment mapper dùng formatter một lần.',
  `- **${driverMismatches.length} case lỗi constraint**: cả Java/PHP đều 400 và rollback, nhưng raw Oracle ORA-02290/SQL/schema khác MySQL SQLSTATE 3819/SQL/schema. Expected Java giữ nguyên; không dựng giả Oracle stack/SQL trong PHP. Owner #11/contract cần chốt error contract hoặc ngoại lệ portability.`,
  `- **${timeMismatches.length} case timestamp**: còn khác số chữ số giây lẻ của now fields. Có Java DTO 7 chữ số so với PHP/MySQL 6; chính hai lượt Java cũng đổi độ dài do bỏ trailing zeros. [Chứng cứ](timestamp-width-diagnostic.json). Không thêm chữ số giả hoặc đổi normalization để báo pass.`,
  ...(otherMismatches.length?[`- ${otherMismatches.length} mismatch khác: xem findings.json; chưa được phân loại là driver/timestamp.`]:[]),
  '- MR/PR dispatch, thanh toán và replay qua Payment thật: live PHP đã pass assertions và DB; blocker thiếu Payment service của evidence #19 cũ không còn áp dụng cho checkout này.',
  '- Readback alias bug #19 đã sửa: mysql2 từng gộp hai cột `is_active`; giữ expected `[1,1]` và chạy lại đủ bốn lượt. Cả hai DB hiện pass 7/7 Scheduling readback.',
  '','Owner handoff được ghi tại đây; chưa có owner giải quyết/xác nhận, không gửi comment hoặc đóng issue thay chủ dự án.',
  '','## Phần chưa chạy và phạm vi','',
  '- Stress kéo dài, concurrency Oracle, production cron/fixedDelay cadence và provider SePay thật; nghiệm thu toàn 35 controller #48.',
  '- Sửa Scheduling/Appointment và Shared/model theo yêu cầu, kèm một delegate formatter Payment để tránh nối fraction hai lần. Không sửa Java/frontend/CI hoặc expected/normalization.',
  '- Các phase và giới hạn: [FIXES14.md](../../FIXES14.md). Không commit/push/PR.',
  '- Oracle volume test được tái dùng, không claim fresh setup. Dữ liệu fixture tổng hợp; private env/JWT/raw JVM logs không export.',
  '','Lệnh tái chạy, ma trận và lỗi setup đã xử lý: [ISSUE14.md](../../ISSUE14.md). Command/exit/time/hash: [checks-final.json](checks-final.json).',''];
fs.writeFileSync(path.join(output,'STATUS.md'),lines.join('\n'));
console.log(`Exported issue14: Java/API/expiry/concurrency verified; PHP parity=${execution.parityPassed}; checks=${allChecksPass}; readyToClose=${status.readyToClose}`);
if(!status.readyToClose)process.exitCode=1;
