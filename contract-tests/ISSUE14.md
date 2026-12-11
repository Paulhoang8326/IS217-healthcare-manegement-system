# Issue #14 — nghiệm thu Scheduling / Appointment

Phạm vi: [issue #14](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/14),
6 Scheduling + 9 Appointment API, command hết hạn và cạnh tranh MySQL 8.
Kết quả thực: [evidence/issue14/STATUS.md](evidence/issue14/STATUS.md).
Chi tiết các bản sửa theo thứ tự ưu tiên: [FIXES14.md](FIXES14.md).
Đối chiếu toàn bộ controller thuộc #48; không mở rộng implementation sang module khác.

## Contract và môi trường

Dùng nguyên expected/fixture/normalization của #18/#19 và ma trận
[SCHEDULING_APPOINTMENT_MATRIX.md](SCHEDULING_APPOINTMENT_MATRIX.md).
`run-issue14.mjs` chỉ cập nhật đầu vào ngày UTC của ca `today-inclusive`, sinh lại
16 file import, rồi thực thi Java trước PHP cho từng collection. Không coi import
có dòng dữ liệu là thành công: Java thực tế bị CHECK capacity=0 chặn; file chỉ có
header/hàng trống được kiểm riêng. Mismatch status/header/message/date/number/null
và ordering được giữ nguyên, kể cả khi tất cả assertion trong một case pass.

Chuẩn bị Node >=22, JDK 21, Docker Linux/MySQL 8/Oracle 21c theo [RUNBOOK.md](RUNBOOK.md).
Chỉ dùng schema test `CONTRACT18`, `healthcare_contract18` và `healthcare_test`.
Không chạy đồng thời hai collection trên cùng schema hoặc hai suite trên `healthcare_test`.
Container PHP phải mount checkout tại `/app`, dependency tại `/app/backend/vendor`;
không có config cache trỏ sang database khác.

Trong `contract-tests/`, sau khi setup Java/PHP theo RUNBOOK:

```powershell
node scripts/run-issue14.mjs
node scripts/expiry-issue14.mjs java
node scripts/expiry-issue14.mjs local <test-php-container>
```

Lệnh contract trả 1 nếu parity fail, dù Java pass và đã capture đủ. Báo cáo nằm
trong `reports/issue14`, độc lập với evidence lịch sử #19. Private env, credential,
JWT, source archive/JAR và log JVM nằm trong `.runtime`/env ignored.
Hai server baseline giữ nguyên cổng 18019/18018 và database 15218/13318.
Java job dùng thêm JVM của cùng JAR trên cổng loopback 18029, override delay thành
1000ms, rồi dừng đúng process được runner tạo. PHP gọi command thật hai lần.
Oracle volume của lượt này được tái dùng từ project #19; không tuyên bố fresh setup.
JAR đã clean-build trong #19 được dùng lại sau khi xác minh commit archive và
SHA256 archive/JAR; các process và HTTP capture của #14 được chạy mới.

Tạo database `healthcare_test` và cấp quyền cho user test trước khi chạy kiểm tra
PHP, như phần Database test trong README gốc. Migrate riêng schema đó bằng
`docker exec -e DB_DATABASE=healthcare_test <test-php-container> php artisan migrate --force`.

```powershell
node scripts/check-issue14.mjs <test-php-container>
node scripts/export-issue14.mjs
```

`check-issue14` chạy tuần tự concurrency → PHP module tests → Shared → Payment
regression → Pint → PHPStan → schedule:list; lưu command, thời gian, exit code và
SHA256 log. Có thể chọn check,
ví dụ `node scripts/check-issue14.mjs <test-php-container> phpstan`.
Có thể chọn MySQL test khác trên cùng Docker network bằng `--db-host=<test-mysql>`.
Lượt chốt 44 test dùng MySQL 8.0.46/READ-COMMITTED với `/var/lib/mysql` trên tmpfs;
đây vẫn là MySQL thật, chỉ thay storage của database test để giảm thời gian DDL.
Lượt API/job và 33 race dùng MySQL test trên Docker volume như báo cáo riêng.
Phải truyền `DB_DATABASE=healthcare_test` vào process Docker trước khi Laravel boot;
chỉ force biến trong phpunit.xml không thay thế môi trường process. Suite mới có
guard kiểm database thật trước khi tạo fixture. Suite dọn dữ liệu của schema test
này sau mỗi case, giữ migration; không chạy ở database có dữ liệu cần giữ.

## Ma trận cạnh tranh

11 tình huống × 3 lượt = 33 case, 1.050 assertion. Hai process PHP độc lập boot
application thật và gọi HTTP kernel/Artisan, có hai MySQL connection riêng; process
quan sát dùng connection thứ ba. Đây là kiểm tra cạnh tranh có điều khiển, không
phải stress test hay bằng chứng HTTP qua nhiều web worker.

| Tình huống | Sau commit / rollback |
|---|---|
| Hai patient tranh slot cuối | 1 booking/invoice; loser 400 `Doctor schedule is full`; queue/count/version chỉ tăng một lần |
| Cùng patient, khác schedule | Một active booking; schedule thua giữ count/queue/version=0 |
| Duplicate webhook cùng transaction | Hai response cùng owner; chỉ một transaction SUCCESS/invoice PAID |
| Hai appointment dùng cùng transaction ID | Payment thua rollback; appointment/invoice còn PENDING/UNPAID, version 0 |
| Payment trước expiry | CONFIRMED/PAID; job không nhả slot |
| Expiry trước payment | PAYMENT_EXPIRED/UNPAID; webhook 400; count giảm, queue giữ |
| Payment trước cancel | CONFIRMED/PAID; cancel 400, một transaction |
| Cancel trước payment | CANCELLED/UNPAID; payment 400, không transaction |
| Update trước booking | Capacity mới và counter booking cùng được giữ, version=2 |
| Booking trước PUT đã load version cũ | PUT thật trả 409; capacity/note cũ không ghi đè booking |
| Booking đầu rollback, booking chờ tiếp tục | Không orphan invoice/appointment; chỉ booking thứ hai tồn tại, queue/count/version=1 |

Process đầu giữ transaction/row lock bằng barrier. Runner chỉ nhả khóa khi query
của process thứ hai hiện trong MySQL PROCESSLIST và còn bị chặn ít nhất 150ms.
Ca stale PUT giữ booking sau SELECT FOR UPDATE, để PUT load version 0 rồi UPDATE
bị chặn; booking commit version 1, SQL optimistic update của PUT thực sự thất bại.
Không thêm trường version vào DTO. Mỗi ca đọc lại capacity/count/queue/version,
state, invoice, transaction và thời điểm paid/cancelled sau khi cả hai process thoát.
`concurrency.json` lưu connection IDs và toàn bộ giá trị readback tổng hợp.

Job live kiểm PENDING quá hạn, due-at-prepare, future và null; giữ nguyên các row
khác, UNPAID invoice và transaction, counter không âm, queue không giảm, version
chỉ tăng cho hai row hết hạn; quét lần hai giữ nguyên toàn bộ state. Due-at-prepare
là thời gian DB khi chuẩn bị, không phải frozen exact-equality assertion.
Exact equality/manual-vs-webhook quirks và đăng ký everyMinute/withoutOverlapping
được kiểm thêm trong PHP module tests. Không tuyên bố cron và Java fixedDelay
có cadence giống hệt hoặc đã kiểm provider SePay production.

## Handoff và giới hạn

Lượt đầu chỉ nghiệm thu; sau đó sửa backend/Shared theo thứ tự người dùng yêu cầu,
chi tiết tại [FIXES14.md](FIXES14.md). Không đổi Java/frontend/CI/expected/policy để
che mismatch; không commit/push/PR hoặc đóng issue. MR/PR được kiểm bằng HTTP và service Payment thật trong collection;
stub của PHP regression test được ghi riêng, không thay thế bằng chứng tích hợp.
Không có lượt PHP snapshot được replay trong công việc này.

Một lỗi readback #19 được sửa tối thiểu: alias riêng `doctor_active` và
`account_active`, vì mysql2 ghi đè hai cột cùng tên `is_active` trong object row.
Expected `[1,1]` không đổi; báo cáo mới kiểm đủ cả hai field.

Các lượt setup đầu phát hiện: quyền truy cập Docker/CIM cần môi trường chạy được
cấp quyền; PHPStan mặc định 128MB hết bộ nhớ (chạy lại 512MB); helper trùng phương
thức final PHPUnit; mismatch env DB/JWT trong worker; barrier stale dùng stdin
không cần thiết; kết quả UPDATE mysql2 không phải array. Những lỗi runner này đã
được sửa và chạy lại, không đưa chúng vào kết quả pass của ứng dụng. Các báo cáo
final giữ thời gian/hash riêng, không sửa evidence cũ của #18/#19.
Lượt `artisan test --configuration=...` đầu có 44 test/428 assertion pass nhưng exit 1
vì Artisan đã truyền thêm configuration mặc định. Runner chuyển sang PHPUnit trực
tiếp với một configuration và chạy lại đầy đủ. Lỗi Pint fully-qualified type của
test mới được sửa bằng import `Application`, rồi kiểm lại. Log các lượt đầu nằm
trong `modules-warning-attempt.txt` và `pint-style-attempt.txt` của evidence #14.

Kết quả chưa chạy: stress kéo dài, concurrency trên Oracle, nghiệm thu toàn 35
controller #48 và cadence production/nhà cung cấp SePay thật. #14 vẫn chưa đủ điều
kiện đóng khi còn strict mismatch hoặc chưa có owner xử lý/xác nhận các finding.
