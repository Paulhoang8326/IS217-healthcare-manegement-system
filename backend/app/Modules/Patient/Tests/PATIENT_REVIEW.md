# Rà soát tĩnh Patient — issue #37

Kết quả kiểm thử thực thi sau lượt rà soát này: [PATIENT_API.md](PATIENT_API.md).
Phần dưới giữ lại nội dung và giới hạn của lượt rà soát tĩnh trước khi chạy test.

Đối chiếu [issue #37](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/37)
và Java commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.
Đây là rà soát mã nguồn; chưa chạy PHP, HTTP, PHPUnit, Pint, PHPStan hoặc contract tests.
Không commit/push. Báo cáo không phải bằng chứng parity runtime.

## Đối chiếu 8 endpoint

Các đường dẫn dưới đây có prefix `/api/patients`. Quyền dùng literal `ROLE_*`
qua middleware chung; ADMIN giữ quyền kế thừa QUIRK-01 của Shared.

| Method/path | Quyền | Thành công | Đối chiếu Java |
|---|---|---|---|
| GET `/` | ADMIN, RECEPTIONIST | 200 Page | Controller:26–30; Service:27–31. Chỉ Patient active, SpringPage, sort theo thuộc tính entity. |
| GET `/{id}` | ADMIN, RECEPTIONIST, DOCTOR, PHARMACIST, TECHNICIAN | 200 DTO | Controller:32–36; Service:34–38,113–120. Không tồn tại/inactive đều 404 tiếng Việt. |
| GET `/me` | PATIENT | 200 DTO | Controller:38–42; Service:90–95. Email principal, không lọc active. |
| PUT `/me` | PATIENT | 200 DTO | Controller:44–50; Service:97–111. Transaction; CCCD khác null và không blank mới kiểm tra trùng, message tiếng Anh. |
| POST `/` | ADMIN, RECEPTIONIST | 201 DTO | Controller:52–56; Service:40–66. Account tùy chọn; kiểm tra tồn tại → active → đã linked → CCCD; tạo Patient active trong transaction. |
| PUT `/{id}` | ADMIN, RECEPTIONIST | 200 DTO | Controller:58–63; Service:68–80. Transaction; lookup active trước, CCCD khác null kiểm tra trùng loại trừ ID hiện tại, message tiếng Việt. |
| DELETE `/{id}` | ADMIN, RECEPTIONIST | 204, body rỗng | Controller:65–70; Service:82–88. Transaction; chỉ set Patient inactive, không sửa account. |
| GET `/search` | ADMIN, RECEPTIONIST | 200 DTO đơn | Controller:72–76; Service:122–135; Repository:29–34. Query bắt buộc; active AND (trim CCCD = trim query OR trim phone = trim query). |

Nguồn các tên file trong bảng:
[controller](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/PatientController.java),
[service](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/PatientServiceImpl.java),
[repository](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/repository/PatientRepository.java).

## Các phần đã rà soát

- `/me` và `/search` đứng trước `/{id}`. Bind Long/body/query trước method-security;
  `PatientRequest` kế thừa BaseRequest, không thêm constraint ngoài DTO.
- Request có 9 field đúng kiểu. Chỉ `fullName` NotBlank, `gender` Pattern,
  `dateOfBirth` PastOrPresent, giữ nguyên message. `fullName` vẫn bắt buộc ở PUT.
- Response có đủ 12 field, camelCase, null, ID/isActive số nguyên, ngày qua JavaDate.
  Không trả nguyên model, không lộ password/role. Walk-in có accountId/email null.
- Mapper giữ null khi update, bỏ qua accountId/isActive, chỉ normalize gender như Java.
  Model chung StoresEmptyStringAsNull giữ chuỗi rỗng trong response ngay sau save.
- Create/update kiểm tra CCCD kể cả blank khi khác null; updateMe có điều kiện riêng.
  Query duplicate không lọc inactive. Migration `2026_11_26_100001_use_binary_collation.php`
  đã đặt `utf8mb4_0900_bin` cho Patient/Account, giữ phân biệt hoa/thường/dấu/khoảng trắng cuối.
- Search giữ query gốc cho 404, trim ký tự space tại SQL ở hai vế, không fuzzy/tìm tên.
  NULLIF giữ trim-rỗng thành NULL như Oracle; nhiều match đi lỗi chung 500.
- Không có @Version ở Patient, không có @Lock ở các method được 8 endpoint gọi.
  Không port findByIdForUpdate vốn phục vụ Appointment. Bốn method ghi giữ transaction.

## Sửa trong lượt rà soát

1. `PatientRepository::findByAccount_Email`: đổi EXISTS sang LEFT JOIN và dùng chung
   singleResult với search. `QUIRK-NEW`: email null tạo `account.email IS NULL`, nên có thể
   khớp walk-in; nhiều kết quả phải lỗi 500 thay vì âm thầm lấy bản ghi đầu.
   Nguồn baseline: PatientRepository.java:20; Patient.java:25–27; Service:92–111.
   Cơ chế Spring Data JPA 4.0.3: [JpqlUtils.java:68–99](https://github.com/spring-projects/spring-data-jpa/blob/4.0.3/spring-data-jpa/src/main/java/org/springframework/data/jpa/repository/query/JpqlUtils.java#L68),
   [ExpressionFactorySupport.java:98–103](https://github.com/spring-projects/spring-data-jpa/blob/4.0.3/spring-data-jpa/src/main/java/org/springframework/data/jpa/repository/query/ExpressionFactorySupport.java#L98),
   [JpaQueryCreator.java:512–523](https://github.com/spring-projects/spring-data-jpa/blob/4.0.3/spring-data-jpa/src/main/java/org/springframework/data/jpa/repository/query/JpaQueryCreator.java#L512).
2. `findAllByIsActive`: fetch content trước; suy tổng từ partial page, chỉ count khi cần,
   không gắn sort JOIN vào count. Kiểm tra offset sau resolve sort.
   Nguồn: [PageableExecutionUtils.java:41–72](https://github.com/spring-projects/spring-data-commons/blob/4.0.3/src/main/java/org/springframework/data/support/PageableExecutionUtils.java#L41).
3. `save`: `QUIRK-NEW` chuyển MySQL 1406 (data too long) qua generic handler 500,
   còn lỗi constraints tiếp tục qua Shared. Không thêm validation giới hạn độ dài.
   Nguồn kiểu/độ dài: Patient.java:29–57; Service:64,78,110.
   Bằng chứng Oracle ORA-12899 đã có từ module Staff ở cùng baseline:
   `../../Staff/Tests/doctor-db-errors.fixture.json`. Đây không phải lượt đo Patient mới;
   body lỗi driver MySQL không được coi là khớp nguyên văn Oracle.

## Bổ sung sort CLOB và body lỗi DB

Theo lựa chọn của người dùng: giữ status, format và message nghiệp vụ theo Java;
chẩn đoán lỗi DB giữ riêng cho từng driver, không yêu cầu giả lập nguyên văn schema/SQL Oracle.

- `findAllByIsActive` vẫn resolve thuộc tính Java và offset trước khi thực thi query.
  Khi sort resolve thành `medicalHistory`, dừng ở generic 500 trước khi MySQL sắp xếp TEXT.
  Áp dụng cho ASC/DESC, sort lặp, ignorecase và các alias mà propertyPath resolve được.
  Không phụ thuộc có dữ liệu hay không; không đổi thành lỗi validation 400.
- `QUIRK-NEW`: nguồn [Patient.java:49–51](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/entity/Patient.java#L49)
  khai báo `@Lob String medicalHistory`. Oracle 21c [LOB Restrictions](https://docs.oracle.com/en/database/oracle/oracle-database/21/adlob/LOB-restrictions.html)
  không cho ORDER BY LOB. Java không catch riêng lỗi này, nên đi generic handler 500.
  PHP dùng chẩn đoán compatibility rõ ràng, không gán mã ORA giả:
  `An unexpected error occurred: Cannot sort Patient.medicalHistory: ORDER BY on CLOB is not supported by the Java Oracle baseline`.
  Đây không phải bản capture body Oracle. Hibernate có thể báo lỗi function khi LOWER gặp CLOB;
  cách ghi chẩn đoán riêng không yêu cầu PHP dựng lại wrapper/function/SQL của Hibernate.
- `save` chỉ chuyển MySQL 1406 sang RuntimeException để giữ 500 như ORA-12899.
  Message lấy từ PDO exception gốc (giữ SQLSTATE và chẩn đoán native), fallback errorInfo;
  giữ previous exception. Không đưa schema Oracle hoặc SQL Hibernate giả vào message.
- Các QueryException còn lại được rethrow. Constraint unique/FK/check/null tiếp tục qua Shared:
  400 `Request violates database constraints. Please check unique fields, enum values and data types`.
  Message nghiệp vụ 404/409 của service không bị chuyển đổi.
- Shared renderer tiếp tục trả body text, `text/plain;charset=UTF-8`; generic 500 có prefix
  `An unexpected error occurred: `. Không thêm JSON envelope hay exception renderer riêng.

## Giới hạn xác nhận

Chưa chạy bất kỳ kiểm tra thực thi nào theo yêu cầu. Cần Java/MySQL contract khi được cho phép
để xác nhận rollback, role matrix, malformed input, sort và lỗi DB theo runtime.
Sort CLOB đã có guard tương thích về status; body chẩn đoán DB cố ý giữ theo driver như lựa chọn
của người dùng. Các nhánh này mới được đối chiếu tĩnh, chưa có kết quả thực thi Patient mới.
Các helper BaseRequest/SpringParameters/SpringPage, JWT, schema và provider được dùng lại,
không chỉnh ngoài phạm vi module Patient trong lượt này.
