import path from 'node:path';
import {root,readJson} from './common.mjs';
import fs from 'node:fs';
const r=name=>readJson(path.join(root,'reports',name+'.json'));
const audit=r('final-audit'),coverage=r('coverage'),tests=r('framework-tests'),setup=r('fresh-setup');
const covered=coverage.endpoints.filter(e=>e.executedCases.java).length;
const rows=coverage.collections.map(c=>`| ${c.target} / ${c.collection} | ${c.responses} | ${c.assertions} | ${c.failedAssertions} | ${c.status} |`).join('\n');
const items=audit.items.map(item=>`| ${item.item} | ${item.status} | ${item.evidence} |`).join('\n');
const google=r('google-integration-status');
const text=`# Issue #18 — kết quả cuối, 2026-12-03 (Asia/Saigon)

**Chưa đánh dấu nghiệm thu toàn bộ.** Technical framework/evidence checks đã chạy;
Google OAuth thành công vẫn blocked, PHP parity vẫn fail. Không dùng Java pass
hoặc unit test để ghi PHP/provider pass. Chưa commit, chưa tạo PR, chưa đóng issue.

## Kiểm chứng thực

| Backend / collection | Responses | Assertions | Failed assertions | Kết quả |
|---|---:|---:|---:|---|
${rows}

Framework: ${tests.tests} tests, ${tests.failed} failed. Charset/byte preservation,
precision, billing consistency, JWT signature/claims/TTL/nbf, time order đến nano giây,
UUID/code bindings và stale-JAR rejection có regression checks. Harness mock chỉ
là test framework, không phải baseline thật.

Fixture v2: 105 dòng. Mỗi DB đã seed/readback hai lần; đọc lại field khai báo và
cột default, giá/ngày/trạng thái/null/BCrypt/FK alias; values Oracle/MySQL bằng
nhau sau normalization ID. Probe cố ý đổi price giữ nguyên count bị reject rồi
rollback trên cả hai DB. Xem java-reset/local-reset.json, không chỉ count/hash đầu vào.

## Đối chiếu 8 thiếu sót

| Mục | Trạng thái có bằng chứng | Phạm vi |
|---|---|---|
${items}

Mục 5: JWT có live login smoke; now/UUID/requestCode còn lại có regression tests,
không claim mọi endpoint sử dụng chúng đã live verified. Mục 7 chỉ Google
negative fixtures đã thực thi; valid OAuth còn thiếu:
${google.missingInputs.map(input=>'- '+input).join('\n')}

SMTP loopback đã nhận đúng một mail tổng hợp, không lưu nội dung/token. HTML,
PDF upload/download và callback SePay/duplicate có live Java evidence. Đây không
phải mail/Google/SePay provider production verification; không có chuyển tiền thật.

## Setup sạch và provenance

Project mới: ${setup.setup.project}. Setup hoàn tất lúc ${setup.setup.completedAt}.
Oracle ${setup.oracle.version}, ${setup.oracle.migrations} Flyway migrations;
MySQL isolation ${setup.mysql.isolation}. JAR được clean-build từ thư mục mới
extract archive pin; capture có archive/JAR hash và kiểm PID/hash process khởi động.
Source/JAR hash cụ thể nằm trong fresh-setup.json và mỗi capture.
Volume freshness: ${audit.items.find(item=>item.item===8).volumeFreshness?.status??'not-recorded'}.
Kiểm trước/sau Docker inspect phải đủ ba volume DB/vendor, đúng nhãn project,
không có volume tồn tại trước và thời gian tạo nằm trong lượt setup. Tên project
không thay thế chứng cứ này. Audit không gắn với một hậu tố tên môi trường.

Lần cold setup trước phát hiện user Oracle tạo dở thiếu CREATE SESSION. Đã sửa
grant idempotent, kiểm hồi phục, rồi chạy lại toàn bộ trên project mới nêu trên.
Không che lỗi lần đầu; WORKFLOW_LOG.md ghi lịch sử và kết quả.

## Mismatch PHP và scope

So sánh strict cả status/headers/body vẫn fail ở mọi collection; xem comparison-*.json.
CORS, charset và fractional seconds khác nhau; nhiều route PHP chưa có trong
checkout e186612. Giữ lỗi thực tế, không normalize away hoặc sửa module ngoài #18.
Auth/Staff/Patient/Payment có thể là việc Người 3 ở issue khác, không gộp vào #18.
Không triển khai CI của #47, không nghiệm thu concurrency #14 hoặc toàn backend #48.

## Coverage và tiêu chí nghiệm thu

Inventory ${coverage.endpoints.length} endpoint: ${covered} có case Java đã chạy,
${coverage.endpoints.length-covered} chưa chạy. Có request không đồng nghĩa endpoint
đạt toàn bộ success/negative/role/state branches; collections đầy đủ thuộc #19/#20.

1. Cùng collection đã chạy hai baseUrl; private env không export; full readback
   resets và cross-DB equivalence có evidence. PHP contract pass không được suy ra.
2. Có baseline HTTP Java thực, thời gian, source/JAR/schema provenance, fixture state
   và danh sách case/endpoint đã/chưa chạy. Không có snapshot giả.
3. Body parse 400 text khác validation 400 JSON; null/nested keys/list/numbers/
   date/time/text/HTML/PDF giữ nguyên. Có live nested probe và byte-level tests.
4. RUNBOOK có setup sạch/readiness/config/commands và blocker cụ thể. Google positive
   chưa verified; vì vậy readyForFullAcceptance vẫn false trong final-audit.json.

Không bao gồm node_modules, .runtime, private env, uploads, Google token hoặc raw
server logs. Export script scan secret/token và không cho report bị redaction/
transport error làm evidence. Các mismatch thực vẫn được export để review.
`;
fs.mkdirSync(path.join(root,'evidence'),{recursive:true});fs.writeFileSync(path.join(root,'evidence','STATUS.md'),text);
console.log('Updated STATUS from actual evidence, preserving failed/blocked status.');
