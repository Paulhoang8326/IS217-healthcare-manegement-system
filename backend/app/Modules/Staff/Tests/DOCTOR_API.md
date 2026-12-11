# Issue #31 — kiểm thử toàn bộ 7 endpoint Doctor

Ngày kiểm tra: 2026-12-10. Phạm vi mã nguồn: module Staff và phản hồi 401 trong Shared JwtFilter;
chưa commit/push. Sửa Shared để xử lý 16 khác biệt charset theo yêu cầu đối chiếu tiếp.
Mốc PHP: `5cf0e1a` cùng các thay đổi đang có trong working tree.
Đối chiếu [issue #31](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/31)
và Java baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

## PHPUnit và kiểm tra mã

| Kiểm tra | Kết quả |
|---|---|
| Toàn backend, `php artisan test --compact --do-not-cache-result --log-junit=/tmp/doctor31-remediation-full.xml` | PASS, 966 tests, 6.433 assertions, 422,28 giây |
| Regression JWT/role, gồm 3 ca byte encoding mới | PASS, 117 tests, 410 assertions, 39,26 giây |
| `node --test backend/app/Modules/Staff/Tests/doctor-contract-comparison.test.cjs` | PASS, 26 tests |
| `php vendor/bin/pint --test` | PASS, 456 file PHP |
| `php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | PASS, 0 errors |

PHP 8.4.28, MySQL 8.0, Node 24.15.0, Newman 6.2.3, Java 21.0.9, Oracle XE 21c.
Runtime PHP test có memory limit 1 GB. PHPUnit dùng `healthcare_test`; HTTP contract dùng
`healthcare_contract31` riêng nên không tranh chấp việc reset schema. Oracle dùng schema test
`STAFF31_LIST_20261210` tách biệt. Không dùng SQLite hoặc mock để thay kết quả integration.

Full suite trên mã đã sửa bao gồm regression lỗi quá dài cột của cả ba endpoint ghi,
các ca Doctor hiện có và 3 ca encoding 401 mới. Các lượt kiểm tra riêng được báo riêng,
không cộng dồn vào số 966. PHP chạy từ bản sao mã nguồn trong container để giảm chi phí
bind mount Windows; dependency giữ nguyên từ volume Composer đang dùng.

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

Kết quả Newman sau sửa: **250 requests, 361 assertions, 0 failures trên mỗi môi trường**.
HTTP status khớp **250/250**; status + body khớp **247/250**;
contract strict (status, Content-Type, body) khớp **247/250**. Theo chính sách lỗi DB được
người dùng chọn, khớp **250/250**, **0 khác biệt chưa xử lý**. Trạng thái DB cuối khớp hoàn toàn:
8 doctor, 37 account. Ba nội dung lỗi DB đặc thù vendor vẫn có trong `differences` của report.

Body JSON được so sánh theo giá trị, không phụ thuộc thứ tự key hay Unicode escaping, như
contract trước đó. `bodyBase64` giữ nguyên byte response; `rawBytesMatched` báo riêng độ khớp byte,
không dùng để tuyên bố JSON serialization giống hệt. Với plain text, strict comparison bao gồm byte.
Byte body giống hệt ở 152/250 response; 95 response JSON chỉ khác serialization,
3 response còn lại là diagnostic DB. Toàn bộ 17 response 401 khớp status, header và byte,
gồm 16 ca cũ và một ca Unicode mới.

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

## Xử lý 19 khác biệt còn lại

16 khác biệt 401 đã sửa trong `Shared/Http/Middleware/JwtFilter.php`: header thành
`text/plain;charset=ISO-8859-1`, nội dung được encode ISO-8859-1 theo servlet writer của
Java `SecurityConfig`. Không đổi 400/403 sang charset này. Regression bao gồm ASCII, Latin-1,
ký tự không biểu diễn được; collection thêm JWT có accountId `é€😀` và so sánh cả byte response.
`// QUIRK-NEW` đặt ngay chỗ encode; nguồn `config/SecurityConfig.java:80–92` của commit baseline
(`setContentType(TEXT_PLAIN)` và `getWriter().write(...)`), đã xác minh bằng HTTP thực tế.

Ba lỗi DB giữ thông báo MySQL nguyên bản theo lựa chọn của người dùng. Chính sách opt-in
`doctor-data-too-long-v1` chỉ chấp nhận tuple đã kiểm chứng: HTTP 500, plain text UTF-8,
Oracle ORA-12899 trên `DOCTOR.FULL_NAME`, giới hạn 200, cùng lỗi MySQL `full_name` tại row 1,
request POST `/api/doctors` hoặc PUT `/api/doctors/{id|me}` có fullName vượt giới hạn.
Actual size phải khớp byte UTF-8 của payload; SQL phải đúng insert/update của baseline.
Tên schema Oracle có thể khác môi trường. Cột khác, HTTP status khác, route khác, SQL khác,
raw bytes không khớp diagnostic hoặc chi tiết lỗi lạ đều bị từ chối.

`compare-doctor-contract.cjs` không sửa response; `doctor-db-errors.fixture.json` giữ ba diagnostic
đã capture từ baseline cho regression. Bộ 26 tests gồm positive capture và negative guards,
kiểm tra JSON serialization, tính bất biến của evidence, và từ chối normalize khác biệt 401.
`differences` luôn giữ raw mismatch, `equivalences` ghi quy tắc áp dụng;
`unresolvedDifferences` quyết định kết quả theo policy. Mặc định `strict` vẫn trả exit code 1
cho ba thông báo DB khác nhau. Không tuyên bố parity byte tuyệt đối.

## Rà soát diff lần cuối

Đã đọc lại issue #31 và toàn bộ diff so với `5cf0e1a`, gồm cả file mới chưa tracked.
Đối chiếu lại JAR/provenance đúng commit và SHA-256 nêu trên; kiểm tra cả Request/Response,
model dùng chung và các repository phụ thuộc dù các file này không cần sửa.

| Endpoint | Nguồn `DoctorServiceImpl.java` | Điểm đã rà lại |
|---|---|---|
| GET list | 34–38 | findAll không lọc inactive, phân trang/sort tại SQL, đủ projection |
| GET theo ID | 40–44, 145–160 | doctorId trước accountId, inactive active=true trong response, read-only không flush |
| GET me | 46–52 | account.email, giữ inactive, message 404 có email |
| PUT me | 54–81 | specialty chỉ khi non-null và trước duplicate, exclude doctor ID thực, mapper giữ null, không relink/reactivate |
| POST | 83–113 | thứ tự account/active/link/license/identity/specialty, specialty null thành 500, active=1, HTTP 201 |
| PUT theo ID | 115–135 | luôn lookup specialty, exclude path ID, mapper rồi set specialty, rollback khi lỗi |
| DELETE | 137–143 | findOrThrow, soft-delete doctor, account giữ nguyên, HTTP 204 rỗng |

Quyền và thứ tự bind trước method security đối chiếu `DoctorController.java:31–78`;
mapping đối chiếu `DoctorMapper.java:14–107`. Không thêm constraint ngoài DoctorRequest,
lock/version hoặc transaction ghi cho GET. Giữ các khác biệt runtime đã có evidence ở trên.

Phát hiện và thu hẹp một ảnh hưởng ngoài Doctor: resolver sort và message offset overflow mới
trong `StaffPage` trước đó cũng áp dụng cho Administrator, Receptionist, Technician, Pharmacist,
Accountant. Hiện chỉ Doctor dùng resolver mới; 5 loại còn lại giữ alias và message tại HEAD.
`StaffPageTest` kiểm tra cả 5 endpoint để chặn ảnh hưởng này tái xuất hiện. Bỏ đổi tên biến
không cần thiết trong `DoctorController::getMe/updateMe`.

Phần production diff còn lại gồm 5 file Staff (controller, service, DoctorRepository,
StaffPage, route Doctor) và đúng 1 file Shared JwtFilter. Shared chỉ đổi encoding/header 401
để xử lý 16 mismatch theo yêu cầu trước; các file test Shared chỉ cập nhật expectation 401
và kiểm tra byte encoding. Không sửa model/enum/migration, frontend, Java, module khác,
dependencies, config/provider hoặc khung `contract-tests`. Ba diagnostic DB vẫn giữ raw và
policy đã được chọn, không mở rộng allowlist trong lượt review này.

Kết quả kiểm tra sau khi thu hẹp phạm vi:

| Kiểm tra | Kết quả |
|---|---|
| `php -d memory_limit=1G artisan test app/Modules/Staff/Tests --compact --do-not-cache-result --log-junit=/tmp/issue31-review-staff.xml` | PASS, 45 tests, 645 assertions, 357,15 giây |
| `php vendor/bin/pint --test` | PASS, 457 file PHP |
| `php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | PASS, 0 errors |
| Node comparator và syntax của hai runner | PASS, 26 tests; syntax hợp lệ |
| Kiểm tra lại snapshot Java/PHP và DB đã lưu | 247 strict + 3 equivalent, 0 unresolved; DB khớp |
| `git diff --check`, `git diff --cached --check` | PASS |

Lượt này chạy lại toàn bộ Staff trên MySQL riêng và các kiểm tra mã; không chạy lại full backend
hoặc gửi lại Newman HTTP. Kết quả full backend 966 tests và Newman 250 request mỗi bên ở trên
là lượt trước khi thu hẹp StaffPage và thêm 5 regression cuối, được giữ nguyên evidence.
Nhánh xử lý Doctor trong StaffPage giữ nguyên; test Doctor được chạy lại trong 45 ca Staff.
JUnit cuối ở `.drafts/issue31/final-review-staff.xml`, danh sách file/hash khi rà soát ở
`.drafts/issue31/final-review-scope.json`. Không thay index, commit, push hoặc tạo PR.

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
$env:DOCTOR_CONTRACT_DB_ERROR_POLICY = 'doctor-data-too-long-v1'
$env:DOCTOR_CONTRACT_REPORT_DIR = '<thư mục lưu evidence>'
node backend/app/Modules/Staff/Tests/run-doctor-contract.cjs
node --test backend/app/Modules/Staff/Tests/doctor-contract-comparison.test.cjs
```

Dependency dùng từ `contract-tests/package-lock.json`. Runner xuất collection, response Java/PHP
(gồm `bodyBase64`), request checkpoint JSONL và report vào thư mục tạm hoặc
`DOCTOR_CONTRACT_REPORT_DIR`; không xuất bearer token. Bỏ biến policy để kiểm tra strict;
policy không được nhận diện bị từ chối.
Artifact cuối ở `.drafts/issue31/remediation-verified/`; lượt trước sửa với 19 khác biệt vẫn giữ
tại `.drafts/issue31/full-contract-final/`. JUnit mới: `.drafts/issue31/remediation-phpunit.xml`
và `remediation-auth.xml`. Các container/network và schema test riêng đã được dọn;
Oracle test được trả về trạng thái dừng ban đầu. Chưa commit/push.
