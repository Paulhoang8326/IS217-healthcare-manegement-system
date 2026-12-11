# Issue #44 — kết quả kiểm tra ngày 11/12/2026

## Cập nhật: sửa đúng phạm vi module Payment

Theo yêu cầu chỉ sửa module Payment, đã sửa thêm lỗi mất microsecond khi lưu `MedicalRecord.updated_at`, `LabTestRequest.paid_at/updated_at` và `MedicalServiceRequest.paid_at/updated_at`. Thay đổi chỉ nằm trong 3 repository Payment và test; không sửa shared, model dùng chung, module MedicalRecord/Appointment, config hoặc dependency/package.

Hai ca regression cash/webhook đã thất bại trước sửa (`123456` bị lưu thành `000000`) và đạt sau sửa. Lượt mới đạt **76 test / 663 assertion** (riêng Payment: **24 test / 124 assertion**), Pint 14 file và PHPStan 0 lỗi. Chạy lại PHP HTTP: **142 request / 197 assertion đạt**; concurrency MySQL: **8/8 đạt**, có kiểm amount/version và propagate/rollback. Dùng lại capture Java baseline đã xác minh ở lượt trước, không chạy lại Java trong cập nhật này.

So sánh nghiêm ngặt vẫn là **121/142**; DB readback và cửa sổ timestamp không có lỗi. 21 ca khác biệt là các nhóm precision của clock, charset 401 từ shared và chẩn đoán riêng của Oracle/MySQL được mô tả bên dưới; không đồng nghĩa với 21 lỗi nghiệp vụ Payment độc lập. Không thêm chữ số nano giây giả hoặc thông báo Oracle giả, không sửa comparator để bỏ các sai khác đó. Charset 401 không thể sửa đúng trong module Payment vì request bị chặn ở middleware JWT chung trước controller.

Evidence của bản cập nhật: [summary/hash code](evidence/module-scope-fix.json), [JUnit 76 test](evidence/phpunit-module-scope-fix.xml), [capture PHP](evidence/php-module-scope-fix.json), [comparison](evidence/comparison-module-scope-fix.json), [concurrency MySQL](evidence/concurrency-module-scope-fix.json). Các bảng/capture phía dưới là lượt kiểm tra trước cập nhật này, được giữ làm lịch sử thay vì ghi đè evidence.

Lệnh regression mới: `docker compose -f .drafts/issue44/compose.json exec -T php php artisan test app/Modules/Payment/Tests app/Modules/Appointment/Tests/AppointmentTest.php app/Modules/MedicalRecord/Tests/MedicalRecordApiTest.php --compact --do-not-cache-result --log-junit /validation/module-scope-fix.xml`. Pint/PHPStan và HTTP/concurrency dùng lại lệnh bên dưới. Không commit hoặc push.

## Lượt kiểm tra trước cập nhật

Đã chạy thực tế cả 6 endpoint Payment trên PHP/MySQL và Java/Oracle. Chưa đạt parity tuyệt đối: 121/142 ca khớp khi giữ nguyên precision thời gian, Content-Type và nội dung lỗi DB. Không commit, push hoặc sửa Java.

## Baseline và môi trường

- Java: `eltuzk/healthcare-management-system`, commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`; Java 21, Oracle XE 21.3, schema riêng `PAYMENT44`, Flyway V32.
- Đã kiểm hash archive `2bb44011357461ed6950c3054afd9de8aff62e6495fa353f29166ed6903692af` và JAR `ecb95073a50636844ccc32cbf06f1ef3abe5b0cfc498390946c2e37e000becf6` với provenance của bản build sạch từ archive baseline. Không build lại hoặc sửa Java trong lượt này.
- PHP 8.4, MySQL 8.0, READ COMMITTED; database `healthcare_test` riêng trong project Docker `issue44-payment-check`. Dữ liệu tổng hợp, không gửi tiền/mail thật.
- Cùng fixture được insert độc lập vào hai DB; map ID/code qua alias. Collection Newman chạy qua HTTP thật, có cả chuyển tiếp MR/PR từ Appointment. Response export không có request headers, token hoặc secret.

## Kết quả cuối

| Kiểm tra | Kết quả |
|---|---|
| Newman Java | 142 request, 197 assertion đạt, 0 lỗi kết nối |
| Newman PHP | 142 request, 197 assertion đạt, 0 lỗi kết nối |
| So sánh response nghiêm ngặt | 121/142 khớp; 21 ca còn sai khác bên dưới |
| DB readback | Không có sai khác trong các giá trị đã kiểm: status, total, received, số giao dịch, MR version, trạng thái thanh toán lab/service |
| Concurrency Java/Oracle | 8/8 đạt |
| Concurrency PHP/MySQL | 8/8 đạt |
| PHPUnit Payment + hồi quy Appointment/MedicalRecord | 74 test / 645 assertion đạt |
| Chạy lại Payment sau bản sửa cuối | 22 test / 106 assertion đạt |
| Pint | 14 file đạt |
| PHPStan Payment | 0 lỗi, memory limit 512M |

Concurrency giữ khóa bằng connection độc lập, quan sát ít nhất 2 HTTP request đang chờ khóa qua Oracle `v$session` hoặc MySQL `performance_schema.data_lock_waits`, rồi mới mở khóa. Mỗi MR/PR có 4 ca: cùng ID giao dịch; khác ID trên cùng hóa đơn; cash đến trước webhook; cùng ID trên hai owner khác nhau. Kiểm số giao dịch bằng 1, số invoice PAID, received amount và trạng thái MR. Đây là DB thật, không phải SQLite hoặc mock.

## Phạm vi ca kiểm tra

- GET list/detail: 7 role, anonymous, ownership MR/Appointment/Prescription, QUIRK-01 ADMIN, hồ sơ thiếu, ID thiếu/sai kiểu; ba filter và phối hợp filter, query prescriptionId bị bỏ qua, thứ tự giao dịch, camelCase/null/kiểu tiền.
- Cash MR: required/min/size/sai kiểu/JSON hỏng; receipt/note giữ khoảng trắng; tổng 0, thiếu/thừa tiền; syncBilling đổi tổng; tạo invoice còn thiếu và rollback khi amount sai; status DRAFT; version và propagate lab/service.
- Cash PR: quyền ADMIN/ACCOUNTANT/PHARMACIST; không parse body kể cả JSON hỏng; thanh toán đúng total hiện tại; paid idempotent, total 0 và lỗi DB.
- Webhook MR/PR: public, DTO không Bean Validation; secret thiếu/sai; ưu tiên header, Apikey phân biệt hoa/thường, fallback Authorization; transferType, account, amount; tìm code content/description/code, numeric code, lowercase, code hỏng/overflow; thiếu owner/invoice; paid idempotent; duplicate cross-owner; gateway mặc định; bỏ qua transactionDate trong payload; ghi rawData=content; lỗi DB và rollback; chuyển tiếp từ Appointment.
- PHPUnit bổ sung secret chưa cấu hình và regression microsecond lưu DB/response. Những nhánh này không được tính là parity runtime Java riêng ngoài các ca Newman.

## Đã sửa

1. Mapper không còn làm mất microsecond đã lưu; dùng định dạng local datetime không timezone, giữ null. Các PaymentRecord được khóa và PaymentTransaction mới dùng date format có microsecond trước khi gán thời gian. Không giả tạo chữ số nano giây PHP không lưu được.
2. Định dạng tổng tiền trong message sai amount webhook theo Java/Oracle (`50`, `50.1` thay vì `50.00`, `50.10`).
3. Sửa 3 lỗi PHPStan về so sánh decimal với null qua helper chuyển tiền thành JSON number.
4. Giữ quirk runtime đo được: payload vượt độ dài cột content trả 500, thay vì chuyển mọi lỗi này thành Business 400. Unique constraint/conflict vẫn trả 400 và đã kiểm bằng concurrency.

## Sai khác còn lại — không tính là đạt parity

- **15 ca** khác độ dài phần lẻ của thời gian tạo mới. Java/Windows sinh tới 7 chữ số, PHP DateTime và DB lưu tối đa microsecond; số zero cuối cũng thay đổi giữa hai lần chạy. Invoice mới do MedicalRecordBillingService tạo còn chịu format timestamp của module đó. Dữ liệu thời gian cố định có microsecond đã khớp sau sửa; thời gian now được kiểm nằm trong cửa sổ UTC của từng lượt, precision vẫn giữ để báo sai khác. Không sửa shared/model/module MedicalRecord ngoài phạm vi issue #44.
- **4 ca anonymous**: Java trả `text/plain;charset=ISO-8859-1`, middleware JWT dùng chung của PHP trả `text/plain;charset=UTF-8`. Status 401 và body khớp. Owner: Shared/JwtFilter (Người 1 theo issue). Không thêm middleware riêng để che sai khác này.
- **2 ca content vượt cột DB**: cả hai trả 500 và rollback đúng; body chẩn đoán driver khác nhau (ORA-12899 và SQL Hibernate so với MySQL 1406). Không giả lập chuỗi lỗi Oracle/schema name trong PHP.

`compare.mjs` trả exit 1 vì các sai khác này; không thay expected response Java để làm PHP đạt. ID trong message/code được map bằng alias có binding; không thay null/key/order/enum/giá trị nghiệp vụ. Timestamp now chỉ thay giá trị bằng marker sau kiểm cửa sổ thời gian; precision được so riêng và không bị bỏ qua.

## QUIRK-NEW và nguồn

- Phần lẻ thời gian: Java `mapper/PaymentRecordMapper.java:25-27,57` và runtime list/detail/cash; PHP `Resources/PaymentRecordMapper.php::dateTime`.
- Overflow content thành runtime 500: Java `service/impl/PaymentRecordServiceImpl.java:306-316,464-469`; `mr-db-constraint`, `pr-db-constraint` trong evidence. Java không vào catch DataIntegrity cho ORA-12899 ở môi trường baseline này.
- Hồ sơ patient chỉ được tra khi stream có phần tử: Java `PaymentRecordServiceImpl.java:69-70`, được kiểm qua list-empty-admin.

## Evidence và cách chạy lại

- [Tóm tắt và hash code](evidence/summary.json)
- [Mọi sai khác response](evidence/comparison.json)
- [Capture Java](evidence/java.json), [capture PHP](evidence/php.json)
- [JUnit hồi quy 74 test](evidence/phpunit-regression.xml), [JUnit Payment cuối 22 test](evidence/phpunit-payment.xml)
- Scripts fixture, Newman, kiểm DB và concurrency nằm tại `.drafts/issue44/` ở gốc workspace; private collection/env chứa credential tổng hợp bị giữ ở draft, không export.

Các lệnh cuối đã chạy (từ gốc repository; lệnh PHP trong container chạy tại backend):

```text
docker compose -f .drafts/issue44/compose.json exec -T php php artisan test app/Modules/Payment/Tests app/Modules/Appointment/Tests/AppointmentTest.php app/Modules/MedicalRecord/Tests/MedicalRecordApiTest.php --compact --do-not-cache-result --log-junit /validation/phpunit-final.xml
docker compose -f .drafts/issue44/compose.json exec -T php php artisan test app/Modules/Payment/Tests --compact --do-not-cache-result --log-junit /validation/payment-final.xml
docker compose -f .drafts/issue44/compose.json exec -T php php vendor/bin/pint --test app/Modules/Payment
docker compose -f .drafts/issue44/compose.json exec -T php php vendor/bin/phpstan analyse app/Modules/Payment --no-progress --memory-limit=512M
node .drafts/issue44/contract.mjs java
node .drafts/issue44/contract.mjs local
node .drafts/issue44/concurrency.mjs java
node .drafts/issue44/concurrency.mjs local
node .drafts/issue44/compare.mjs
```

Sau sửa adapter alias cho ID nằm trong message/code lowercase, đã áp dụng lại normalization có binding lên capture HTTP hiện hữu bằng `renormalize.mjs`, không gửi request giả hoặc thay body nghiệp vụ. PHPStan lần đầu với 128M hết bộ nhớ; chạy lại 512M đạt. Các lỗi fixture trong lượt đầu đã được sửa theo response Java và lượt cuối đã đạt toàn bộ assertion Newman.

Trong lúc bổ sung assertion concurrency, fixture thử lại từng gặp precision queue và semantics unique chứa NULL của Oracle; đã đổi sang queue MAX+1 trong schema test. Lượt concurrency cuối đạt đủ 8/8 trên cả hai DB, có kiểm received amount, paidAt, version và propagate/rollback lab/service. Các lượt setup/fixture lỗi không được tính là test backend đạt.

Môi trường Docker/PID Java do lượt này tạo được dừng sau khi thu evidence; không xóa volume Oracle có sẵn. Muốn chạy lại cần `node .drafts/issue44/setup.cjs`, compose up, tạo schema bằng `runtime.mjs oracle-user`, chạy Java theo `provenance.json`/`java.properties` trong draft và migrate PHP trước khi seed. Không reset schema ngoài PAYMENT44/healthcare_test.
