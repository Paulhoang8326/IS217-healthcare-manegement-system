# Issue #31 — kiểm thử toàn bộ 7 endpoint Doctor

Ngày kiểm tra: 2026-12-10. Phạm vi mã nguồn: module Staff; chưa commit/push.
Mốc PHP: `5cf0e1a` cùng các thay đổi đang có trong working tree.
Đối chiếu [issue #31](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/31)
và Java baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

## PHPUnit và kiểm tra mã

| Kiểm tra | Kết quả |
|---|---|
| Toàn backend, `php artisan test --compact --do-not-cache-result --log-junit=/tmp/doctor31-full.xml` | PASS, 962 tests, 6.415 assertions, 1017,52 giây |
| `php artisan test app/Modules/Staff/Tests/DoctorApiTest.php --compact --do-not-cache-result --log-junit=/tmp/doctor31-regression.xml` sau sửa | PASS, 3 tests, 60 assertions, 15,09 giây |
| `php vendor/bin/pint --test` | PASS, 455 file PHP |
| `php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | PASS, 0 errors |

PHP 8.4.28, MySQL 8.0, Node 24.15.0, Newman 6.2.3, Java 21.0.9, Oracle XE 21c.
Runtime PHP test có memory limit 1 GB. PHPUnit dùng `healthcare_test`; HTTP contract dùng
`healthcare_contract31` riêng nên không tranh chấp việc reset schema. Oracle dùng schema test
`STAFF31_LIST_20261210` tách biệt. Không dùng SQLite hoặc mock để thay kết quả integration.

Full suite bắt đầu trước khi thêm regression mới; sau khi kết thúc, chạy lại riêng toàn bộ
`DoctorApiTest` trên mã đã sửa. Trong full suite có 39 ca Staff, gồm 20 ca list và hai ca CRUD Doctor
đã có. Số test regression sau sửa được báo riêng, không cộng vào số 962 như cùng một lượt chạy.

## Contract Java/PHP

`run-doctor-contract.cjs` chạy cùng collection và fixture/ID trên hai server.
JAR Java đã được kiểm tra SHA-256 từ provenance clean build của đúng commit:
`ecb95073a50636844ccc32cbf06f1ef3abe5b0cfc498390946c2e37e000becf6`.
Không sửa Java hoặc shared contract harness.

| Endpoint | Quyền trong contract |
|---|---|
| GET `/api/doctors` | ADMIN, RECEPTIONIST |
| GET `/api/doctors/{doctorId}` | ADMIN, RECEPTIONIST |
| GET `/api/doctors/me` | DOCTOR; giữ authority kế thừa của ADMIN |
| PUT `/api/doctors/me` | DOCTOR; giữ authority kế thừa của ADMIN |
| POST `/api/doctors` | ADMIN |
| PUT `/api/doctors/{doctorId}` | ADMIN |
| DELETE `/api/doctors/{doctorId}` | ADMIN |

Mỗi endpoint có đủ ma trận 8 role, thiếu/sai JWT; các endpoint ghi có ca JSON hỏng,
thiếu/sai kiểu field, constraint ngày/giới tính/tên/giấy phép và thứ tự bind trước method security.
Bộ GET list thêm các ca phân trang, sort scalar/quan hệ/hoa thường/null/sort lặp và lỗi query.
Ca nghiệp vụ bao gồm:

- Tài khoản missing/inactive/đã liên kết; giấy phép và CCCD trùng; chuyên khoa missing/inactive/null.
- Doctor ID ưu tiên trước account ID, fallback, missing/invalid ID, inactive read-only reactivation.
- `/me` tra email trong principal với accountId claim cố ý khác; giữ null/empty string/date/boolean/string.
- Hai kiểu update giữ account liên kết, điều kiện chuyên khoa khác nhau và duplicate exclusion theo path ID.
- PUT thất bại rollback reactivation; DELETE lặp và DELETE bằng accountId; giữ account active độc lập.
- Lỗi giới hạn cột DB trên POST, PUT theo ID và PUT `/me`.
- So sánh trực tiếp trạng thái lưu: toàn bộ field của 8 doctor và trạng thái 37 account fixture.

Kết quả Newman cuối: **249 requests, 360 assertions, 0 failures trên mỗi môi trường**.
HTTP status khớp **249/249**; status + body khớp **246/249**;
status + body + Content-Type khớp **230/249**. Trạng thái DB cuối khớp hoàn toàn:
8 doctor, 37 account. 19 strict mismatch được giữ nguyên trong report:
16 charset của phản hồi 401, 3 nội dung lỗi DB đặc thù vendor (chi tiết bên dưới).

## Lỗi đã sửa

POST với `fullName` dài 201 ký tự không có annotation giới hạn độ dài trong DTO.
Java baseline thực tế trả 500 qua generic handler khi Oracle phát sinh ORA-12899; PHP trước sửa
trả 400 vì Shared phân loại MySQL 1406/SQLSTATE 22001 là constraint violation.

`DoctorRepository::save` hiện chuyển riêng MySQL 1406 thành RuntimeException để đi generic 500,
giữ nguyên các QueryException khác. Không thêm validation hoặc hardcode lỗi Oracle vào ứng dụng.
`DoctorApiTest::test_oversized_unconstrained_fields_return_java_generic_status_and_roll_back`
kiểm tra cả ba endpoint ghi và xác nhận không thêm doctor, không đổi dữ liệu hoặc reactivation khi lỗi.

`// QUIRK-NEW` đặt tại logic chuyển lỗi. Nguồn: `DoctorServiceImpl.java:80,112,134`
(`updateMe`, `create`, `update` gọi repository.save), và `GlobalExceptionHandler.java:71–74` generic handler;
bằng chứng trực tiếp là response Java trong ca `create database length constraint` của lượt đầu.
Expected 400 của ca này đã được sửa thành 500 theo **Java quan sát được**, trước khi chạy lại cả hai phía.
Snapshot lượt đầu được giữ riêng, không ghi đè bằng kết quả PHP.

## Giới hạn parity cần giữ rõ

- 401: Java trả `text/plain;charset=ISO-8859-1`, PHP Shared JwtFilter trả UTF-8. Status và message trùng.
  Đây là phần Shared thuộc owner hạ tầng theo issue; chưa sửa ngoài module Staff.
- Quá dài cột DB: sau sửa cùng status 500, nhưng Java trả chi tiết ORA-12899, schema, SQL Oracle;
  PHP trả chi tiết lỗi MySQL. Không dựng chuỗi Oracle giả hoặc bỏ phần khác biệt khỏi phép so sánh.

Runner trả exit code 1 khi còn bất kỳ strict mismatch nào, kể cả hai nhóm trên.
Không tuyên bố parity tuyệt đối dù assertions nghiệp vụ pass.

## Chạy lại

Chuẩn bị schema Java sạch đúng baseline và database PHP test, nạp fixture tổng hợp với cùng ID.
Fixture phải có 20 tài khoản spacer để kiểm tra va chạm doctorId/accountId, 4 doctor ban đầu,
2 specialty active/inactive và các account candidate; không dùng database cần giữ dữ liệu.
Runner chỉ gọi các API Doctor tại loopback; các request ghi thay đổi fixture test.

```powershell
$env:DOCTOR_CONTRACT_FIXTURE = '<đường dẫn fixture-full.json đã seed giống nhau>'
$env:DOCTOR_CONTRACT_JWT_SECRET = '<secret chung của hai server test>'
$env:DOCTOR_CONTRACT_JAVA_URL = 'http://127.0.0.1:18032'
$env:DOCTOR_CONTRACT_PHP_URL = 'http://127.0.0.1:18033'
node backend/app/Modules/Staff/Tests/run-doctor-contract.cjs
```

Dependency dùng từ `contract-tests/package-lock.json`. Runner xuất collection, response Java/PHP,
report strict mismatch vào thư mục tạm hoặc `DOCTOR_CONTRACT_REPORT_DIR`; không xuất bearer token.
Các artifact của lượt chạy này ở `.drafts/issue31/full-contract-final/`, JUnit được giữ trong
`.drafts/issue31/`. Các container/network và schema test riêng đã được dọn;
Oracle test được trả về trạng thái dừng ban đầu. Chưa commit/push.
