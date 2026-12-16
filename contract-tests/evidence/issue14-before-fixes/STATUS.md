# Issue #14 — kết quả nghiệm thu

Ngày 2026-12-11 (Asia/Saigon); export 2026-12-11T15:02:21.853Z UTC. **Chưa đủ điều kiện đóng issue.**

Java baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`; PHP checkout `c15a6accef29e5bbb31b152427fc4968e5a0c0ec`. Backend không có diff trong lượt API.

## 15 API — HTTP thật + DB readback

| Target | Collection | Responses | Assertions | Fail | DB pass |
|---|---|---:|---:|---:|---:|
| java | scheduling | 108 | 354 | 0 | 7/7 |
| local | scheduling | 108 | 354 | 17 | 7/7 |
| java | appointment | 171 | 583 | 0 | 28/28 |
| local | appointment | 171 | 583 | 2 | 28/28 |

279 case cho 6 Scheduling + 9 Appointment endpoint. Cùng expected #19, Java chạy trước PHP; không có transport error/redaction.

| Strict comparison | Mismatch | Chỉ header | Có payload/status |
|---|---:|---:|---:|
| scheduling | 108/108 | 86 | 22 |
| appointment | 171/171 | 151 | 20 |

Header-only vẫn FAIL. Fractional seconds, null, số tiền, message, thứ tự và raw text bytes giữ nguyên. [findings.json](findings.json) có owner/case và response Java/PHP.

## Cạnh tranh, job và kiểm tra PHP

- MySQL 8.0.46 / READ-COMMITTED: **33/33 controlled races, 1.050 assertions**; 11 tình huống × 3 lượt; mỗi ca có hai PHP process/connection và connection quan sát riêng.
- Bao gồm slot cuối, cùng patient khác schedule, payment/expiry và payment/cancel hai thứ tự, duplicate/conflict webhook, update/booking, PUT stale 409 và rollback/booking chờ.
- [concurrency.json](concurrency.json) giữ 33 barrier quan sát SQL bị chặn và state/counter/queue/version/invoice/transaction sau commit/rollback. Không gọi đây là stress test.
- Job thật Java @Scheduled/Oracle và PHP Artisan/MySQL: due rows hết hạn, future/null không đổi, invoice/transaction giữ nguyên, quét lặp không trừ slot hai lần. [Java](java-expiry.json), [PHP](local-expiry.json).
- PHP module tests: **44 passed (428 assertions; 2 PHPUnit notices; exit 0)**. Đây là regression PHP; test có stub/mock không được dùng làm live parity.
- pint: **PASS**, exit 0; [log](pint.log).
- phpstan: **PASS**, exit 0; [log](phpstan.log).
- schedule: **PASS**, exit 0; [log](schedule.log).
- Framework: **92/92 pass**, không thay thế Java/PHP acceptance. PHP snapshot replay: **chưa chạy**.

## Mismatch và bàn giao owner

- Shared / #47: CORS `access-control-allow-origin: *` xuất hiện ở PHP, Java không có trong các request này; 237 case chỉ khác header vẫn fail.
- Shared + #11/#12/#13: fractional precision của thời gian fixture/generated, updatedAt và message conversion query parameter khác Java.
- Scheduling / #11: ISO/dd/MM/yyyy/SMART/duplicate-name inline-string dates bị PHP từ chối trước CHECK; numeric Excel date đạt CHECK nhưng text tên constraint khác. File hỏng: Java 400, PHP 201 với 0 dòng. Không ghi import-data success.
- Appointment / #13: hai ca sai amount vẫn khác expected amount text (`150000` so với `150000.00`).
- MR/PR dispatch, thanh toán và replay qua Payment thật: live PHP đã pass assertions và DB; blocker thiếu Payment service của evidence #19 cũ không còn áp dụng cho checkout này.
- Readback alias bug #19 đã sửa: mysql2 từng gộp hai cột `is_active`; giữ expected `[1,1]` và chạy lại đủ bốn lượt. Cả hai DB hiện pass 7/7 Scheduling readback.

Owner handoff được ghi tại đây; chưa có owner giải quyết/xác nhận, không gửi comment hoặc đóng issue thay chủ dự án.

## Phần chưa chạy và phạm vi

- Stress kéo dài, concurrency Oracle, production cron/fixedDelay cadence và provider SePay thật; nghiệm thu toàn 35 controller #48.
- Không sửa Java/backend/frontend/Shared/CI; không thay expected hay normalization; không commit/push/PR.
- Oracle volume test được tái dùng, không claim fresh setup. Dữ liệu fixture tổng hợp; private env/JWT/raw JVM logs không export.

Lệnh tái chạy, ma trận và lỗi setup đã xử lý: [ISSUE14.md](../../ISSUE14.md). Command/exit/time/hash: [checks-final.json](checks-final.json).
