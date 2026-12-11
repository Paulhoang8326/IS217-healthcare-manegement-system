# Kết quả kiểm thử 8 endpoint Patient — issue #37

Kiểm tra ngày 2026-12-11. Không commit/push/PR.
Nguồn hợp đồng: [issue #37](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/37),
Java commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

## Kết quả cuối

| Kiểm tra | Kết quả |
|---|---|
| PHPUnit Patient trên MySQL thật | PASS — 92 tests, 356 assertions, 41,89 giây |
| Newman Java/Oracle | PASS — 219 requests, 319 assertions, 0 failures |
| Newman PHP/MySQL, cùng collection/fixture | PASS — 219 requests, 319 assertions, 0 failures |
| So sánh status + Content-Type + body | 211 strict, 8 chẩn đoán DB tương đương theo policy đã chọn, 0 unresolved |
| State DB sau HTTP | Toàn bộ 30 Patient và 23 Account khớp |
| Pint toàn backend | PASS — 465 file PHP |
| PHPStan toàn backend | PASS — 0 errors |
| Node comparator | PASS — 4 tests, gồm các ca phải từ chối equivalence sai |
| Node syntax, git diff/cached diff whitespace | PASS |

JSON được so sánh đủ field/value/type, không phụ thuộc thứ tự key. Text được so sánh
body và byte gốc, kể cả encoding của 401. Response gốc không bị sửa/normalize.
Không tuyên bố body lỗi DB hoặc toàn bộ JSON bytes giống tuyệt đối.

## Phạm vi HTTP

| Endpoint | Request mỗi server | Phần đã kiểm tra |
|---|---:|---|
| GET `/api/patients` | 50 | Page/default/bounds/empty page, active filter, full DTO, null, sort lặp/quan hệ/ignorecase, CLOB, lỗi property/offset |
| GET `/api/patients/{id}` | 17 | Full DTO/walk-in, ID thiếu/sai kiểu, inactive, ma trận quyền |
| GET `/api/patients/me` | 15 | Lookup email thay accountId claim, inactive patient/account, thiếu hồ sơ, null email/multiple result |
| PUT `/api/patients/me` | 28 | Quyền, body/constraint, inactive, không relink/reactivate, CCCD tiếng Anh, blank đi DB, rollback |
| POST `/api/patients` | 35 | Walk-in/linked, đủ DTO/null/gender/date, account thiếu/inactive/đã linked, CCCD cả inactive/blank, thứ tự lỗi, rollback |
| PUT `/api/patients/{id}` | 32 | Bind path trước body, quyền/validation, active lookup, duplicate tiếng Việt, partial null/empty, không relink, rollback |
| DELETE `/api/patients/{id}` | 15 | 204 body rỗng, soft delete, lặp lại 404, account không bị disable |
| GET `/api/patients/search` | 27 | Exact SQL trim CCCD/phone, active AND (CCCD OR phone), không fuzzy/tên/case-fold, query bắt buộc/lặp/encoded alias, multiple result |

Mỗi endpoint có role ADMIN, RECEPTIONIST, DOCTOR, PATIENT, TECHNICIAN, PHARMACIST,
ACCOUNTANT, NURSE, thiếu token và token hỏng. ADMIN giữ QUIRK-01 của Shared;
admin `/me` đi lookup và trả 404 do fixture không tạo hồ sơ admin.
PHPUnit còn kiểm tra trực tiếp database sau các nhánh lỗi và thay đổi trạng thái.

## Khác biệt chẩn đoán đã chấp nhận

Theo lựa chọn người dùng: giữ status, format, message nghiệp vụ; chẩn đoán DB được giữ
riêng từng driver. Comparator chỉ áp dụng cho các case có category cụ thể, không bỏ qua mọi 500.

- 3 case sort CLOB trực tiếp: Java/Oracle 500 ORA-00932; PHP 500 với chẩn đoán compatibility CLOB.
- 2 case CLOB ignorecase: Java thực tế tạo `UPPER(p.medicalHistory)` và trả 500
  `FunctionArgumentException` (STRING so với CLOB); PHP giữ 500 với chẩn đoán compatibility.
- 3 case fullName quá dài ở POST/PUT/PUT me: Java 500 ORA-12899, PHP 500 MySQL 1406/SQLSTATE 22001.

Tám ca đều giữ raw Java/PHP trong report. Các business message 404/409, parse/validation,
constraint 400, quyền 401/403, JSON và state phải khớp nghiêm ngặt.

## Sửa sau lượt chạy đầu

Lượt đầu: 219 requests mỗi bên, 209 strict, 6 driver-equivalent và 4 unresolved.
Không phát hiện lỗi code production Patient trong phạm vi collection này. Đã sửa runner:

1. Encode literal `query[]` thành `query%5B%5D`. URL thô có `[]` bị Tomcat từ chối 400 HTML
   trước khi vào controller; không đổi API hoặc expected response để chấp nhận lỗi transport.
2. Nhận dạng đúng diagnostic `upper()`/CLOB đã capture từ Java. Policy cũ chỉ nhận dạng lower;
   policy mới bắt đúng FunctionArgumentException, STRING/CLOB, status/header và message PHP cố định.
   Bổ sung negative guard để INTEGER hoặc lỗi DB không liên quan không được coi tương đương.

Sau đó tạo schema Oracle mới và migrate lại đúng database contract riêng, nạp lại fixture
đồng nhất, chạy lại toàn bộ 219 ca. State cuối xác nhận account không đổi, không relink,
soft delete chỉ Patient, lỗi duplicate/độ dài không lưu dữ liệu dở dang.

## Môi trường và provenance

- PHP 8.4.28; MySQL 8.0.46, READ COMMITTED; không dùng SQLite/mock thay DB.
- Java Temurin 21.0.9; Oracle XE 21.3.0; Node 24.15.0; Newman 6.2.3.
- Hash JAR: `ecb95073a50636844ccc32cbf06f1ef3abe5b0cfc498390946c2e37e000becf6`.
- Hash source archive: `2bb44011357461ed6950c3054afd9de8aff62e6495fa353f29166ed6903692af`.
- Đã đối chiếu git archive commit, SHA-256 archive/JAR với clean-build provenance sẵn có;
  không sửa/rebuild Java trong lượt này.
- MySQL tạm: `healthcare_test` cho PHPUnit; `healthcare_contract37` cho HTTP.
  Oracle dùng schema mới có prefix `PATIENT37_`; không đụng schema/dữ liệu ngoài lượt test.
- Container PHP mount code/vendor read-only, storage/cache tạm. Chỉ chạy một suite trên mỗi DB.

## Lệnh và evidence

Trong container PHP test riêng, working directory `/var/www/html`:

```sh
php -d memory_limit=1G artisan test app/Modules/Patient/Tests --compact --do-not-cache-result --log-junit=/tmp/patient37-junit.xml
php vendor/bin/pint --test
php -d memory_limit=1G vendor/bin/phpstan analyse --no-progress --memory-limit=1G
```

Runner trên host cần `PATIENT_CONTRACT_FIXTURE`, `PATIENT_CONTRACT_JWT_SECRET`,
`PATIENT_CONTRACT_REPORT_DIR`; tùy chọn `PATIENT_CONTRACT_JAVA_URL`, `PATIENT_CONTRACT_PHP_URL`.
Chỉ nhận loopback origins. Chỉ chạy trên fixture test sạch ở cả hai server.

```powershell
node backend/app/Modules/Patient/Tests/run-patient-contract.cjs
node --test backend/app/Modules/Patient/Tests/patient-contract-comparison.test.cjs
node --check backend/app/Modules/Patient/Tests/run-patient-contract.cjs
```

Evidence trong workspace (thư mục .drafts bị ignore, không stage):

- [Report cuối](../../../../../.drafts/issue37/contract-final/report.json),
  [Java](../../../../../.drafts/issue37/contract-final/java.json),
  [PHP](../../../../../.drafts/issue37/contract-final/php.json),
  [collection](../../../../../.drafts/issue37/contract-final/patient.postman_collection.json).
- [State report](../../../../../.drafts/issue37/contract-final/state-report.json),
  [Java state](../../../../../.drafts/issue37/contract-final/java-state.json),
  [PHP state](../../../../../.drafts/issue37/contract-final/php-state.json).
- [JUnit](../../../../../.drafts/issue37/phpunit.xml),
  [Pint](../../../../../.drafts/issue37/pint.log),
  [PHPStan](../../../../../.drafts/issue37/phpstan.log),
  [provenance và summary](../../../../../.drafts/issue37/summary.json).

Không chạy lại toàn bộ 900+ tests backend; bộ thực thi là toàn Patient cùng checks mã toàn backend.
Các thay đổi có sẵn ở Staff/Shared được giữ nguyên; lượt này chỉ thêm/sửa test và báo cáo Patient.
