# Issue #14 — kết quả nghiệm thu

Ngày 2026-12-11 (Asia/Saigon); export 2026-12-11T15:56:50.569Z UTC. **Chưa đủ điều kiện đóng issue.**

Java baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`; PHP checkout `c15a6accef29e5bbb31b152427fc4968e5a0c0ec` với bản sửa chưa commit.
Backend diff SHA256: `2e9c6cd9a2dbd96cef854822bf46828982e8bab3dad8d04121659860712b626d`; hash trước/sau capture bằng nhau.

Strict mismatch giảm từ **279 xuống 18**; expected và normalization giữ nguyên. [Bản trước sửa](../issue14-before-fixes/STATUS.md).

## 15 API — HTTP thật + DB readback

| Target | Collection | Responses | Assertions | Fail | DB pass |
|---|---|---:|---:|---:|---:|
| java | scheduling | 108 | 354 | 0 | 7/7 |
| local | scheduling | 108 | 354 | 6 | 7/7 |
| java | appointment | 171 | 583 | 0 | 28/28 |
| local | appointment | 171 | 583 | 0 | 28/28 |

279 case cho 6 Scheduling + 9 Appointment endpoint. Cùng expected #19, Java chạy trước PHP; không có transport error/redaction.

| Strict comparison | Mismatch | Chỉ header | Có payload/status |
|---|---:|---:|---:|
| scheduling | 13/108 | 0 | 13 |
| appointment | 5/171 | 0 | 5 |

Header-only vẫn FAIL. Fractional seconds, null, số tiền, message, thứ tự và raw text bytes giữ nguyên. [findings.json](findings.json) có owner/case và response Java/PHP.

## Cạnh tranh, job và kiểm tra PHP

- MySQL 8.0.46 / READ-COMMITTED: **33/33 controlled races, 1.050 assertions**; 11 tình huống × 3 lượt; mỗi ca có hai PHP process/connection và connection quan sát riêng.
- Bao gồm slot cuối, cùng patient khác schedule, payment/expiry và payment/cancel hai thứ tự, duplicate/conflict webhook, update/booking, PUT stale 409 và rollback/booking chờ.
- [concurrency.json](concurrency.json) giữ 33 barrier quan sát SQL bị chặn và state/counter/queue/version/invoice/transaction sau commit/rollback. Không gọi đây là stress test.
- Job thật Java @Scheduled/Oracle và PHP Artisan/MySQL: due rows hết hạn, future/null không đổi, invoice/transaction giữ nguyên, quét lặp không trừ slot hai lần. [Java](java-expiry.json), [PHP](local-expiry.json).
- PHP module tests: **50 passed (467 assertions; 2 PHPUnit notices; exit 0)**. Đây là regression PHP; test có stub/mock không được dùng làm live parity.
- Shared: **519 tests / 1642 assertions**, exit 0; [log](shared.log).
- Payment liên quan: **24 tests / 124 assertions**, exit 0; [log](payment.log).
- CORS HTTP Java/PHP: **5/5 pass**, gồm no-Origin, same-origin, cross-origin 401/charset, preflight 200 và reject 403. [cors.json](cors.json).
- pint: **PASS**, exit 0; [log](pint.log).
- phpstan: **PASS**, exit 0; [log](phpstan.log).
- schedule: **PASS**, exit 0; [log](schedule.log).
- Framework: **92/92 pass**, không thay thế Java/PHP acceptance. PHP snapshot replay: **chưa chạy**.

## Đã sửa và mismatch còn lại

- Excel: nhận inline/shared string date; chỉ dùng XLS/XLSX reader; text giả Excel trả 400, workbook chỉ có header vẫn 201/0 dòng. Giữ capacity=0 CHECK và rollback như Java.
- Amount/query message: decimal không thêm .00 thừa; query conversion giữ annotation @RequestParam đúng Spring. Không thay amount comparison, validation hoặc HTTP status.
- Header/CORS: bỏ wildcard vô điều kiện; echo cross-origin + credentials, preflight 200; auth entry point dùng ISO-8859-1 như servlet. Mismatch header còn 0/279 case.
- Timestamp/lifecycle: giữ microsecond trong model/JavaDate, trim số 0 cuối; check-in/start/cancel trả snapshot trước flush, DB vẫn commit timestamp/version mới. Payment mapper dùng formatter một lần.
- **6 case lỗi constraint**: cả Java/PHP đều 400 và rollback, nhưng raw Oracle ORA-02290/SQL/schema khác MySQL SQLSTATE 3819/SQL/schema. Expected Java giữ nguyên; không dựng giả Oracle stack/SQL trong PHP. Owner #11/contract cần chốt error contract hoặc ngoại lệ portability.
- **12 case timestamp**: còn khác số chữ số giây lẻ của now fields. Có Java DTO 7 chữ số so với PHP/MySQL 6; chính hai lượt Java cũng đổi độ dài do bỏ trailing zeros. [Chứng cứ](timestamp-width-diagnostic.json). Không thêm chữ số giả hoặc đổi normalization để báo pass.
- MR/PR dispatch, thanh toán và replay qua Payment thật: live PHP đã pass assertions và DB; blocker thiếu Payment service của evidence #19 cũ không còn áp dụng cho checkout này.
- Readback alias bug #19 đã sửa: mysql2 từng gộp hai cột `is_active`; giữ expected `[1,1]` và chạy lại đủ bốn lượt. Cả hai DB hiện pass 7/7 Scheduling readback.

Owner handoff được ghi tại đây; chưa có owner giải quyết/xác nhận, không gửi comment hoặc đóng issue thay chủ dự án.

## Phần chưa chạy và phạm vi

- Stress kéo dài, concurrency Oracle, production cron/fixedDelay cadence và provider SePay thật; nghiệm thu toàn 35 controller #48.
- Sửa Scheduling/Appointment và Shared/model theo yêu cầu, kèm một delegate formatter Payment để tránh nối fraction hai lần. Không sửa Java/frontend/CI hoặc expected/normalization.
- Các phase và giới hạn: [FIXES14.md](../../FIXES14.md). Không commit/push/PR.
- Oracle volume test được tái dùng, không claim fresh setup. Dữ liệu fixture tổng hợp; private env/JWT/raw JVM logs không export.

Lệnh tái chạy, ma trận và lỗi setup đã xử lý: [ISSUE14.md](../../ISSUE14.md). Command/exit/time/hash: [checks-final.json](checks-final.json).
