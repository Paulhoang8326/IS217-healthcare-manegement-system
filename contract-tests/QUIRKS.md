# Sổ QUIRK (Java Baseline)

- **Java baseline repository**: `healthcare-management-system`
- **Java baseline commit**: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`
- **Nguyên tắc**: Theo `AGENTS.md`, giữ nguyên toàn bộ hành vi của Java (không tự sửa bug, không thêm validation/quyền/endpoint). Mục tiêu của sổ này là cố định kỳ vọng hợp đồng và cung cấp ca tái hiện/test cho #18, #19, #20 và giai đoạn 2.
- **Tình trạng kiểm chứng chung**: Tất cả kết luận dưới đây được **xác minh tĩnh từ đọc source** tại commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`; **chưa chạy runtime Java/Oracle** trong task #17 (các điểm cần đo trực tiếp trên runtime được đánh dấu rõ để #18 kiểm chứng).

---

## 1. Các QUIRK đã cấp mã chính thức (`AGENTS.md`)

### `QUIRK-01` — `ROLE_ADMIN` được mở rộng authority nhưng thiếu `TECHNICIAN` và `PHARMACIST` (và va chạm với check `ROLE_PATIENT`)
- **Nguồn**: `security/JwtFilter.java:114-126` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`); tác động phụ tại `service/impl/MedicalRecordServiceImpl.java:93-99`, `service/impl/PrescriptionServiceImpl.java:50-59, 314-336`, `service/impl/PaymentRecordServiceImpl.java:69-83, 100-115, 198-203`
- **Hành vi hiện tại**:
  1. Khi JWT có role `ADMIN` (`ROLE_ADMIN`), `JwtFilter#buildAuthorities` gán danh sách authority: `ROLE_ADMIN`, `ROLE_RECEPTIONIST`, `ROLE_DOCTOR`, `ROLE_PATIENT`, `ROLE_ACCOUNTANT` — **không có** `ROLE_TECHNICIAN` và `ROLE_PHARMACIST`.
  2. Vì `ROLE_ADMIN` có `ROLE_PATIENT` trong `Authentication#getAuthorities()`, các service kiểm tra `isCurrentUserPatient()` mà **không** kiểm tra `!isCurrentUserAdmin()` trước sẽ xem `ADMIN` như `PATIENT` và gọi `findCurrentPatientOrThrow()` (`PatientRepository#findByAccount_Email`):
     - `MedicalRecordServiceImpl#getAll` (`:93-99`)
     - `PrescriptionServiceImpl#getAllPrescriptions` (`:50-59`) và `validatePrescriptionAccess` (`:327-336` dùng bởi `getById` và `getByMedicalRecordId`)
     - `PaymentRecordServiceImpl#getAll` (`:69-83`) và `getById` (`:100-115`)
     *(Ngược lại, `MedicalRecordServiceImpl#validateMedicalRecordAccess` tại `:217` kiểm tra `isCurrentUserAdmin() || isCurrentUserReceptionist()` trước nên không bị lỗi này.)*
- **Vì sao bất thường**:
  - `ADMIN` bị 403 trên các endpoint chỉ cho `TECHNICIAN` / `PHARMACIST` (ví dụ `POST /api/lab-test-requests/{requestId}/results`, `PUT /api/lab-test-results/{id}`, `GET/PUT /api/pharmacists/me`, `GET/PUT /api/technicians/me`).
  - `ADMIN` không có bản ghi `PATIENT` khi gọi `GET /api/medical-records`, `GET /api/prescriptions`, `GET /api/prescriptions/{id}`, `GET /api/prescriptions/medical-record/{id}`, `GET /api/payment-records`, `GET /api/payment-records/{id}` sẽ nhận **404** `"Patient profile not found for account: <email>"` thay vì xem được toàn bộ danh sách/chi tiết!
- **Endpoint/module bị ảnh hưởng**: Toàn bộ endpoint dùng `@PreAuthorize`; riêng nhánh `ROLE_PATIENT` ảnh hưởng `MedicalRecord`, `Pharmacy` (`Prescription`), `Payment`, `LabTestRequest`/`LabTestResult`, `Staff` (`Pharmacist`, `Technician`).
- **Ca tái hiện / case test cần có**:
  - Token `ADMIN` gọi endpoint chỉ có `ROLE_RECEPTIONIST` (`POST /api/appointments/walk-in`) hoặc `ROLE_DOCTOR` (`POST /api/prescriptions`) → qua guard (200/201/400 business).
  - Token `ADMIN` gọi endpoint chỉ có `ROLE_TECHNICIAN` (`POST /api/lab-test-requests/{id}/results`, `PUT /api/lab-test-results/{id}`) → **403**.
  - Token `ADMIN` (account không có row `PATIENT`) gọi `GET /api/medical-records`, `GET /api/prescriptions`, `GET /api/payment-records` → kiểm chứng runtime #18 có trả **404** `"Patient profile not found for account: ..."` như source hay không.
- **Quyết định & tình trạng**: **Giữ nguyên** ở `JwtFilter` (đã có trong `RoleMiddleware.php:53-55`). Xác minh tĩnh từ source; cần xác minh runtime với #18 cho tác động phụ trên 3 service trên.

---

### `QUIRK-02` — `@PreAuthorize` chứa `ROLE_NURSE` không tồn tại
- **Nguồn**: `controller/AdmissionController.java:65, 71, 78` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: Ba endpoint của `AdmissionRecord` (`GET /api/admission-requests/{admissionId}/records`, `POST /api/admission-requests/{admissionId}/records`, `PUT /api/admission-records/{id}`) dùng `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_NURSE')")`. Hệ thống không có actor/role `NURSE` trong seed/schema.
- **Vì sao bất thường**: Nếu một token mang role `NURSE` (hoặc thử `RECEPTIONIST` / `ADMIN` không có `DOCTOR`), `RECEPTIONIST` bị 403 còn `NURSE` không tồn tại trong hệ thống thực tế. `ADMIN` vẫn qua được nhờ `QUIRK-01` mang `ROLE_DOCTOR`.
- **Endpoint/module bị ảnh hưởng**: Module `Admission` (`AdmissionController` các dòng 65, 71, 78).
- **Ca tái hiện / case test cần có**:
  - `DOCTOR` / `ADMIN` (nhờ QUIRK-01) truy cập `GET/POST /api/admission-requests/{id}/records` và `PUT /api/admission-records/{id}` → được phép.
  - `RECEPTIONIST` / `TECHNICIAN` / `PATIENT` truy cập 3 endpoint trên → **403**.
  - Kiểm tra trong middleware PHP vẫn giữ literal `ROLE_NURSE`, không thay bằng `RECEPTIONIST` hay `TECHNICIAN`.
- **Quyết định & tình trạng**: **Giữ nguyên** literal `ROLE_NURSE` (đã có trong `RoleMiddleware.php:40`). Xác minh tĩnh từ source.

---

### `QUIRK-03` — Bảng `PERMISSION`, `ROLE_PERMISSION`, `ACCOUNT_PERMISSION` chỉ CRUD, không dùng để phân quyền
- **Nguồn**: `security/JwtFilter.java:77, 114-126`; `controller/RoleController.java`, `PermissionController.java`, `RolePermissionController.java`, `AccountPermissionController.java` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `JwtFilter` chỉ nạp `ROLE_<roleName>` (và mở rộng `ROLE_ADMIN` theo QUIRK-01), không nạp permission từ `ROLE_PERMISSION` hay `ACCOUNT_PERMISSION`. Mọi `@PreAuthorize` chỉ kiểm tra role/authority dạng `ROLE_*` hoặc `isAuthenticated()`.
- **Vì sao bất thường**: Gán hoặc thu hồi permission cho role/account qua `/api/role-permissions` và `/api/account-permissions` không làm thay đổi quyền gọi bất kỳ API nào.
- **Endpoint/module bị ảnh hưởng**: Module `Rbac` (16 endpoints) và toàn bộ authorization của hệ thống.
- **Ca tái hiện / case test cần có**: Gán một permission tùy ý cho account `PATIENT` qua `POST /api/account-permissions` (bằng `ADMIN`), sau đó `PATIENT` gọi endpoint của `ADMIN`/`DOCTOR` vẫn bị **403**.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

## 2. Các QUIRK mới phát hiện (`QUIRK-NEW`, dùng mã tham chiếu nội bộ `QN-xx`)

> Lưu ý: Không tự cấp số `QUIRK-04+` chính thức; sử dụng `QUIRK-NEW` kèm mã tham chiếu nội bộ `[QN-xx]` để liên kết với `ENDPOINTS.md` và bộ test #19/#20.

### `QUIRK-NEW [QN-01]` — Ném `RuntimeException` / `IllegalArgumentException` thô → HTTP 500 thay vì 404/409/400
- **Nguồn** (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`):
  - `service/impl/RoomTypeServiceImpl.java:35, 42, 55, 58, 70, 73`
  - `service/impl/RoomServiceImpl.java:70, 77, 81, 84, 111, 114, 118, 121, 149, 152`
  - `service/impl/BedServiceImpl.java:37, 48, 62, 66, 76` (`:66` ném `IllegalArgumentException` qua `Bed.BedStatus.valueOf`)
  - `service/impl/ReceptionistServiceImpl.java:36, 47, 59, 71, 78, 83, 94`
  - `service/impl/TechnicianServiceImpl.java:36, 47, 59, 71, 78, 83, 94`
  - `service/impl/PharmacistServiceImpl.java:36, 47, 59, 71, 78, 83, 89, 100`
  - `service/impl/AccountantServiceImpl.java:33, 41, 53, 60, 65, 76`
  - `service/impl/AccountServiceImpl.java:74` (`throw new IllegalArgumentException("Password is required for new accounts")`)
  - `exception/GlobalExceptionHandler.java:71-75` (`@ExceptionHandler(Exception.class)`)
- **Hành vi hiện tại**: Các service trên ném `new RuntimeException(...)` hoặc `new IllegalArgumentException(...)` trực tiếp khi không tìm thấy resource, trùng mã/tên/CCCD/giấy phép, còn ràng buộc con khi xóa, hoặc thiếu password ở `POST /api/accounts`. `GlobalExceptionHandler` không có handler riêng cho `RuntimeException` hay `IllegalArgumentException`, nên rơi vào `handleGeneral(Exception)` và trả **500 `text/plain`**: `"An unexpected error occurred: <message>"`.
- **Vì sao bất thường**: Các lỗi nghiệp vụ/not-found/duplicate lẽ ra là 404/409/400 lại trả HTTP 500. Đặc biệt trong `RoomServiceImpl`, thiếu `room`/`roomType`/`branch` hay trùng `roomCode` trả 500, trong khi kiểm tra `specialty` (`:97, 100, 133, 136`) lại ném `BusinessException` → 400!
- **Endpoint/module bị ảnh hưởng**: `Facility` (`RoomType`, `Room`, `Bed`), `Staff` (`Receptionist`, `Technician`, `Pharmacist`, `Accountant`), `Account` (`POST /api/accounts` khi `password` null/blank).
- **Ca tái hiện / case test cần có**:
  - `GET /api/rooms/999999` → **500** `"An unexpected error occurred: Room not found with id: 999999"` (không phải 404).
  - `POST /api/room-types` trùng tên → **500** `"An unexpected error occurred: Room type name already exists: ..."`.
  - `DELETE /api/rooms/{id}` đang có bed → **500** `"An unexpected error occurred: Cannot delete room: There are beds currently in this room."`.
  - `GET /api/receptionists/999999`, `GET /api/technicians/999999`, `GET /api/pharmacists/999999`, `GET /api/accountants/999999` → **500**.
  - `POST /api/accounts` với `password: null` hoặc `"   "` → **500** `"An unexpected error occurred: Password is required for new accounts"`.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-02]` — `DELETE /api/doctor-schedules/{id}` luôn trả 400 nếu lịch tồn tại
- **Nguồn**: `service/impl/DoctorScheduleServiceImpl.java:225-230` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `delete(Long doctorScheduleId)` gọi `findScheduleOrThrow(doctorScheduleId)` (404 nếu không tồn tại), sau đó **luôn** ném `BusinessException("Không hỗ trợ xóa lịch làm việc bác sĩ")` (HTTP 400).
- **Vì sao bất thường**: Endpoint `DELETE /api/doctor-schedules/{id}` có tồn tại và có `@PreAuthorize`, nhưng không có bất kỳ trạng thái nào cho phép xóa thành công (204).
- **Endpoint/module bị ảnh hưởng**: `Scheduling` (`DELETE /api/doctor-schedules/{id}`).
- **Ca tái hiện / case test cần có**:
  - `DELETE /api/doctor-schedules/999999` → **404** `"Không tìm thấy lịch làm việc bác sĩ với id: 999999"`.
  - `DELETE /api/doctor-schedules/{validId}` với quyền `ADMIN`/`RECEPTIONIST` → **400** `"Không hỗ trợ xóa lịch làm việc bác sĩ"`.
- **Quyết định & tình trạng**: **Giữ nguyên** (chú ý cho #19: không viết test expect 204 thành công). Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-03]` — Fallback `doctorId → accountId` và tự kích hoạt bác sĩ/tài khoản khi tra cứu hoặc tạo/sửa lịch
- **Nguồn**: `service/impl/DoctorScheduleServiceImpl.java:239-265`; `service/impl/DoctorServiceImpl.java:145-160` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `DoctorScheduleServiceImpl#findDoctorOrThrow(Long doctorId)`: Tìm theo `doctorRepository.findById(doctorId)`, nếu không thấy thì fallback sang `doctorRepository.findByAccount_AccountId(doctorId)`. Nếu tìm thấy mà `!doctor.isActive()` hoặc `account.getIsActive() != 1`, tự động set `isActive = 1` cho cả `Doctor` lẫn `Account` và `save`.
  2. `DoctorServiceImpl#findOrThrow(Long doctorId)` (được gọi bởi `GET /api/doctors/{doctorId}`, `PUT /api/doctors/{doctorId}`, `DELETE /api/doctors/{doctorId}`): cũng fallback sang `findByAccount_AccountId(doctorId)` và nếu `!doctor.isActive()` thì tự set `doctor.setIsActive(1)` và `save` (lưu ý `getById` đánh dấu `@Transactional(readOnly = true)` nhưng vẫn gọi `save`!).
- **Vì sao bất thường**:
  - Truyền `accountId` thay cho `doctorId` vẫn chạy được (và `DELETE /api/doctors/{accountId}` sẽ vô hiệu hóa doctor theo `accountId`).
  - Gọi `GET /api/doctors/{id}` trên một bác sĩ đã bị soft-delete (`isActive = 0`) có side-effect bật lại `isActive = 1`!
  - Tạo/sửa lịch bác sĩ cho bác sĩ/account đang inactive lại âm thầm kích hoạt cả bác sĩ và account.
- **Endpoint/module bị ảnh hưởng**: `Scheduling` (`POST /api/doctor-schedules`, `PUT /api/doctor-schedules/{id}`), `Staff` (`GET /api/doctors/{doctorId}`, `PUT /api/doctors/{doctorId}`, `DELETE /api/doctors/{doctorId}`).
- **Ca tái hiện / case test cần có**:
  - Soft-delete doctor (`DELETE /api/doctors/{doctorId}` → `isActive = 0`), rồi gọi `GET /api/doctors/{doctorId}` → kiểm tra response `active: true` (và kiểm chứng runtime trên Oracle xem `readOnly = true` có flush update hay rollback/commit thế nào).
  - Truyền `accountId` của bác sĩ vào `POST /api/doctor-schedules` hoặc `GET /api/doctors/{accountId}` khi không trùng `doctorId` tồn tại.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source; lưu ý #18 kiểm chứng runtime hành vi `save()` trong `@Transactional(readOnly = true)` ở `DoctorServiceImpl#getById`.

---

### `QUIRK-NEW [QN-04]` — `POST /api/doctor-schedules/import` đặt `maxCapacity = 0` mâu thuẫn `CHECK (max_capacity > 0)` (và message liệt kê `EVENING, NIGHT`)
- **Nguồn**: `service/impl/DoctorScheduleServiceImpl.java:130-158` (`:134`, `:147`, `:156`); `db/migration/V1__create_tables.sql:220`; `entity/enums/ShiftType.java:3-6` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. Dòng 147 gán cứng `schedule.setMaxCapacity(0);` khi import Excel.
  2. Trong schema Oracle (`V1__create_tables.sql:220`), bảng `DOCTOR_SCHEDULE` có `CONSTRAINT chk_schedule_capacity CHECK (max_capacity > 0)`.
  3. `saveWithDuplicateHandling` gọi `saveAndFlush`, ném `DataIntegrityViolationException`, thoát ra `catch (Exception e)` ở dòng 156 và bị gói lại thành `BusinessException("Lỗi khi đọc file Excel: " + e.getMessage())` → HTTP **400**! Tương tự, `DuplicateResourceException` từ `validateDuplicateDoctorShift` / `validateDuplicateRoomShift` / `saveWithDuplicateHandling` (dòng 138-139, 152) không phải `BusinessException`, nên cũng bị `catch (Exception e)` tại dòng 156 bọc thành **400** `"Lỗi khi đọc file Excel: ..."` thay vì **409**!
  4. Ngoài ra, dòng 134 báo lỗi `"Ca trực không hợp lệ (MORNING, AFTERNOON, EVENING, NIGHT): ..."` trong khi `ShiftType` enum chỉ có `MORNING` và `AFTERNOON` (và DB `V3__update_doctor_schedule_table.sql:31` có `CHECK (shift IN ('MORNING', 'AFTERNOON'))`).
- **Vì sao bất thường**: Khi có dòng dữ liệu hợp lệ trong file Excel, `importSchedules` luôn thất bại ở bước lưu DB vì vi phạm `chk_schedule_capacity` (chỉ có file Excel không có dòng dữ liệu nào mới trả 201 `createdCount = 0`), và cả lỗi trùng ca cũng trả 400 thay vì 409.
- **Endpoint/module bị ảnh hưởng**: `Scheduling` (`POST /api/doctor-schedules/import`).
- **Ca tái hiện / case test cần có**:
  - Upload file rỗng / không hợp lệ → 400 `"File tải lên trống"` / `"Lỗi khi đọc file Excel: ..."`.
  - Upload file Excel trùng ca bác sĩ hoặc trùng phòng → **400** `"Lỗi khi đọc file Excel: Bác sĩ đã có lịch ở ca này trong ngày đã chọn"` (hoặc `"Lỗi khi đọc file Excel: Phòng đã được phân công..."`), **không** phải 409.
  - Upload file Excel có 1 dòng hợp lệ (bác sĩ active, phòng tồn tại, ngày >= hôm nay, ca `MORNING`) → kiểm chứng runtime #18 nhận **400** `"Lỗi khi đọc file Excel: ..."` do `chk_schedule_capacity`, và file chỉ có header → 201 `{createdCount: 0, schedules: []}`.
- **Quyết định & tình trạng**: **Giữ nguyên** (không tự sửa `maxCapacity = 0` hay gỡ constraint DB). Xác minh tĩnh từ source; cần xác minh runtime trong #18/#19.

---

### `QUIRK-NEW [QN-05]` — Kiểm tra thông điệp đầy lịch `"Doctor schedule is full"` (xác nhận ngoại lệ từ chủ dự án) & lỗi chính tả các thông điệp khác
- **Nguồn**: `service/impl/AppointmentServiceImpl.java:431`; `controller/AuthController.java:40`; `service/impl/EmailServiceImpl.java:64` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Kết quả kiểm tra baseline thực tế**:
  - Issue #17 nêu ngoại lệ được chủ dự án xác nhận là dùng `"Doctor schedule is full"` thay cho `"Doctor shc"`.
  - Khi đọc trực tiếp `AppointmentServiceImpl.java:429-433` tại commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`, code baseline **đã đang dùng** `throw new BusinessException("Doctor schedule is full");` (không còn chuỗi `"Doctor shc"` ở checkout này). Do đó expected contract là **400** `text/plain`: `"Doctor schedule is full"`.
- **Các chuỗi chính tả/cứng khác giữ nguyên theo source**:
  - `AuthController.java:40`: `POST /api/auth/register/verification-email` trả `"Verify successfully."` (giữ nguyên ngữ pháp gốc).
  - `EmailServiceImpl.java:64`: HTML mail dùng `font-family: Time New Roman, san-serif;`.
  - `EmailServiceImpl.java:49-53` và `AuthController.java:63`: hardcode chuẩn hóa `localhost`/`127.0.0.1` sang `http://161.35.109.58`.
- **Endpoint/module bị ảnh hưởng**: `Appointment` (`POST /api/appointments`, `POST /api/appointments/walk-in`), `Auth` (`POST /api/auth/register/verification-email`, `GET /api/auth/register/verification-email`).
- **Quyết định & tình trạng**: **Giữ nguyên** `"Doctor schedule is full"` và các thông điệp/HTML nguyên văn từ baseline `b5c002b`. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-06]` — `GET /api/medical-records/{id}` thiếu kiểm tra quyền sở hữu (`validateMedicalRecordAccess`)
- **Nguồn**: `service/impl/MedicalRecordServiceImpl.java:86-88` (đối chiếu với `getAll` tại `:93-99`, `update` tại `:117`, `complete` tại `:133`, `lock` tại `:150`)
- **Hành vi hiện tại**: `getById` chỉ gọi `findMedicalRecordOrThrow(medicalRecordId)` và trả thẳng response, không gọi `validateMedicalRecordAccess`. Controller cho phép `'ROLE_DOCTOR', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT', 'ROLE_PHARMACIST', 'ROLE_TECHNICIAN'`.
- **Vì sao bất thường**: Một `PATIENT` hoặc `DOCTOR` khác không sở hữu hồ sơ vẫn đọc được chi tiết bệnh án của bệnh nhân khác qua ID, trái với `GET /api/medical-records` (list có lọc theo `currentPatientId` cho patient) và `PUT /api/medical-records/{id}` (kiểm tra ownership).
- **Endpoint/module bị ảnh hưởng**: `MedicalRecord` (`GET /api/medical-records/{id}`).
- **Ca tái hiện / case test cần có**: Patient A tạo token gọi `GET /api/medical-records/{medRecordId_của_Patient_B}` → trả **200** với đầy đủ dữ liệu (không trả 400/403).
- **Quyết định & tình trạng**: **Giữ nguyên** (không tự thêm ownership check). Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-07]` — Workflow tự động hoàn tất hồ sơ khi không có chỉ định nào, và hồ sơ `COMPLETED` vẫn cho phép sửa
- **Nguồn**: `service/impl/MedicalRecordWorkflowServiceImpl.java:73-97` (`allRequestsHaveResults` tại `:88-97`), `service/impl/MedicalRecordServiceImpl.java:114-125, 272-278` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `allRequestsHaveResults(medicalRecordId)` chỉ đếm số `LabTestRequest` và `MedicalServiceRequest` có `status != RESULT_AVAILABLE`. Nếu hồ sơ chưa tạo bất kỳ chỉ định xét nghiệm hay dịch vụ nào (cả hai count = 0), hàm trả về `true`!
  2. Do đó, ngay khi bác sĩ gọi `PUT /api/medical-records/{id}` (dù đang ở `DRAFT` và chưa hề thanh toán `IN_PROGRESS`), `completeIfReady` chuyển luôn `MedicalRecord.status = COMPLETED`, `completedAt = now()`, và `Appointment.status = COMPLETED` (`MedicalRecordWorkflowServiceImpl.java:82-85`)! Tương tự `POST /api/medical-records/{id}/complete` cũng cho phép complete từ `DRAFT` khi chưa có request nào.
  3. `MedicalRecordServiceImpl#validateEditableState` (`:272-278`) cho phép sửa các trạng thái `DRAFT`, `IN_PROGRESS`, và `COMPLETED` (chỉ chặn `LOCKED`).
- **Vì sao bất thường**: Khám bệnh không chỉ định cận lâm sàng vừa cập nhật lần đầu đã tự chuyển sang `COMPLETED`; sau khi `COMPLETED` bác sĩ vẫn gọi `PUT /api/medical-records/{id}` sửa tiếp được (miễn gửi đúng `version`).
- **Endpoint/module bị ảnh hưởng**: `MedicalRecord` (`PUT /api/medical-records/{id}`, `POST /api/medical-records/{id}/complete`), và gián tiếp `LabTestRequest`/`MedicalServiceRequest` (sau khi MR thành `COMPLETED`, không thể tạo thêm request hoặc cập nhật kết quả vì `validateCanCreateRequest` đòi `DRAFT` và `validateCanUpdateRequest` đòi `IN_PROGRESS`).
- **Ca tái hiện / case test cần có**:
  - Tạo MR từ appointment `IN_PROGRESS` → MR ở `DRAFT`. Không tạo lab/service request → gọi `PUT /api/medical-records/{id}` với `version` hiện tại → MR và Appointment đều chuyển `COMPLETED`.
  - Gọi `PUT /api/medical-records/{id}` thêm lần nữa khi MR đang `COMPLETED` (với `version` mới) → thành công **200**.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-08]` — Đơn thuốc đã `PAID` không tính lại `totalPrice` khi sửa đơn; cấp phát xong đánh dấu `isActive = 0`
- **Nguồn**: `service/impl/PrescriptionServiceImpl.java:138-140, 209-211, 286-312` (`:305-309`) (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `updatePrescription` gọi `createOrUpdatePrescriptionPayment`: ở dòng 306 `if (paymentRecord.getPaymentStatus() != PaymentStatus.PAID) { paymentRecord.setTotalPrice(totalPrice); }`. Nếu hóa đơn đơn thuốc đã `PAID`, việc thêm/bớt/đổi số lượng thuốc trong `PUT /api/prescriptions/{id}` cập nhật chi tiết đơn thuốc nhưng **giữ nguyên** `paymentRecord.totalPrice` cũ (và giữ `paymentStatus = PAID`).
  2. `dispensePrescription` (`POST /api/prescriptions/{id}/dispense`) trừ kho lô thuốc theo FEFO và đặt `prescription.setIsActive(0)` (`:210`). Các hàm đọc/sửa/xóa (`getAllPrescriptions`, `getPrescriptionById`, `getPrescriptionByMedicalRecordId`, `updatePrescription`, `deactivatePrescription`) đều lọc `isActive = 1`.
- **Vì sao bất thường**: Bệnh nhân có thể trả tiền đơn thuốc ít rồi bác sĩ sửa đơn tăng số lượng thuốc mà hóa đơn vẫn `PAID` với tổng tiền cũ; sau khi cấp phát thuốc thì đơn thuốc biến mất khỏi API GET (404).
- **Endpoint/module bị ảnh hưởng**: `Pharmacy` (`PUT /api/prescriptions/{id}`, `POST /api/prescriptions/{id}/dispense`, `GET /api/prescriptions/*`).
- **Ca tái hiện / case test cần có**:
  - Tạo đơn thuốc → thanh toán tiền mặt `POST /api/payment-records/prescriptions/{id}/cash` (`PAID`) → gọi `PUT /api/prescriptions/{id}` tăng số lượng thuốc → kiểm tra `totalPrice` trả về trong `PrescriptionResponse` vẫn giữ giá cũ.
  - Gọi `POST /api/prescriptions/{id}/dispense` → trả 200 với `active: false`; gọi lại `GET /api/prescriptions/{id}` → **404**.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-09]` — Báo cáo doanh thu tính chi phí (`totalExpense`) theo `quantity` tồn kho hiện tại của lô thuốc và không lọc theo `gateway`/`ownerType`
- **Nguồn**: `service/impl/RevenueReportServiceImpl.java:62-68` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `totalExpense` lấy tất cả `MedicineLot` có `importDate` trong `[resolvedFromDate, resolvedToDate]` (bất kể `isActive`, `gateway`, `ownerType`) và tính `sum(lot.quantity * lot.importPrice)`. Vì `lot.quantity` bị trừ dần mỗi khi cấp phát đơn thuốc (`PrescriptionServiceImpl#dispensePrescription`), chi phí nhập lô trong báo cáo giảm theo lượng thuốc đã bán!
- **Vì sao bất thường**: Bảng `MEDICINE_LOT` không lưu `initial_quantity`, nên giá trị chi phí lịch sử thay đổi sau khi phát thuốc và không khớp bộ lọc `gateway`/`ownerType`.
- **Endpoint/module bị ảnh hưởng**: `Report` (`GET /api/reports/revenue`).
- **Ca tái hiện / case test cần có**:
  - Tạo lô thuốc `quantity = 10, importPrice = 5000, importDate = today` → `totalExpense = 50000`.
  - Dispense 3 viên từ lô đó → gọi lại `GET /api/reports/revenue` → `totalExpense = 35000`.
  - Truyền `gateway=CASH` hoặc `ownerType=APPOINTMENT` → `totalRevenue` lọc theo tham số, nhưng `totalExpense` không đổi.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-10]` — Upload PDF không kiểm tra `requestId` tồn tại trong DB hay định dạng MIME/PDF
- **Nguồn**: `controller/LabTestRequestController.java:80-92`; `controller/MedicalServiceRequestController.java:72-84` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: Hai endpoint `POST /api/lab-test-requests/{requestId}/upload-pdf` và `POST /api/medical-service-requests/{requestId}/upload-pdf` ghi trực tiếp `file.getBytes()` xuống `uploads/lab/lab_{requestId}.pdf` hoặc `uploads/service/service_{requestId}.pdf` (ghi đè nếu đã tồn tại), **không** truy vấn kiểm tra `requestId` có tồn tại, **không** kiểm tra `file.isEmpty()` hay `Content-Type`/`%PDF`, và trả 200 `ApiResponse.success("Upload PDF thành công")`. Download (`GET .../download-pdf`) chỉ kiểm tra file tồn tại trên đĩa (404 không body nếu thiếu).
- **Vì sao bất thường**: Có thể upload file bất kỳ cho một `requestId` chưa tồn tại trong DB, và upload lần 2 sẽ ghi đè âm thầm.
- **Endpoint/module bị ảnh hưởng**: `LabTestRequest` (`POST/GET .../upload-pdf`, `.../download-pdf`), `MedicalServiceRequest` (`POST/GET .../upload-pdf`, `.../download-pdf`).
- **Ca tái hiện / case test cần có**:
  - `POST /api/lab-test-requests/999999/upload-pdf` với file bất kỳ → **200** `{"success":true,"message":"Success","data":"Upload PDF thành công"}`.
  - `GET /api/lab-test-requests/999999/download-pdf` ngay sau đó → **200** `application/pdf` đúng bytes vừa upload.
  - `GET /api/lab-test-requests/888888/download-pdf` khi chưa upload → **404** body rỗng.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-11]` — Bất đối xứng tạo/map/xóa actor trong `AccountServiceImpl` và `AccountMapper`
- **Nguồn**: `service/impl/AccountServiceImpl.java:85-138, 162-177`; `mapper/AccountMapper.java:48-95` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `AccountServiceImpl#create` tạo sẵn profile actor cho 6 role: `DOCTOR`, `RECEPTIONIST`, `PHARMACIST`, `TECHNICIAN`, `ACCOUNTANT`, `ADMIN` (dùng `fullName` hoặc `"Chưa cập nhật"` / `"Quản trị viên"`, và `licenseNum = "PENDING-" + accountId` cho `DOCTOR`/`PHARMACIST`), nhưng **không** tạo `Patient` cho role `PATIENT` (khác với `AuthServiceImpl#register`).
  2. `AccountMapper#toResponse` có `switch (roleName)` cho `DOCTOR`, `PATIENT`, `RECEPTIONIST`, `PHARMACIST`, `TECHNICIAN`, `ACCOUNTANT`, nhưng **thiếu case `ADMIN`** (và không inject `AdministratorRepository`). Do đó mọi account `ADMIN` luôn trả `fullName: "Chưa cập nhật"` và `actorId: null` dù có bản ghi `ADMINISTRATOR`!
  3. `AccountServiceImpl#delete(id)` chỉ set `isActive = 0` cho `Account`, `Doctor` và `Patient` — **không** cascade sang `Receptionist`, `Pharmacist`, `Technician`, `Accountant`, `Administrator`.
  4. `AccountServiceImpl#update` (`:147-151`) chỉ gọi `accountMapper.updateEntityFromRequest(request, account)` (cập nhật `email`) khi `request.getEmail() != null && !request.getEmail().equals(account.getEmail())`, không cập nhật `password`, không cập nhật `fullName` sang bảng actor.
- **Vì sao bất thường**: Không đồng bộ giữa `AccountServiceImpl#create`, `AccountMapper#toResponse` và `AccountServiceImpl#delete`.
- **Endpoint/module bị ảnh hưởng**: `Account` (`GET/POST/PUT/DELETE /api/accounts*`).
- **Ca tái hiện / case test cần có**:
  - `POST /api/accounts` với role `ADMIN` và `fullName: "Admin A"` → response trả `fullName: "Chưa cập nhật", actorId: null` dù bảng `ADMINISTRATOR` vừa được tạo.
  - `POST /api/accounts` với role `PATIENT` → không tạo row `PATIENT`, `fullName: "Chưa cập nhật", actorId: null`.
  - `DELETE /api/accounts/{id}` của `RECEPTIONIST` → account bị `isActive = 0` nhưng `GET /api/receptionists/{id}` vẫn `isActive = 1`.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-12]` — Nuốt ngoại lệ gửi mail và hardcode URL IP VPS trong mail/HTML xác thực
- **Nguồn**: `service/impl/EmailServiceImpl.java:49-53, 64, 83-85`; `controller/AuthController.java:63` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  - `EmailServiceImpl#sendEmail` bắt mọi `Exception` khi tạo/gửi mail và chỉ `System.err.println(...)`, không ném lỗi ra ngoài.
  - Link xác thực email và quên mật khẩu tự thay `localhost:<port>` / `127.0.0.1(:<port>)` thành `http://161.35.109.58`; trang HTML của `GET /api/auth/register/verification-email` hardcode nút `<a href='http://161.35.109.58/login'...>`.
- **Vì sao bất thường**: Đăng ký hoặc quên mật khẩu vẫn trả 200 kể cả khi cấu hình SMTP lỗi hoặc gửi mail thất bại.
- **Endpoint/module bị ảnh hưởng**: `Auth` (`POST /api/auth/register`, `POST /api/auth/forgot-password`, `GET /api/auth/register/verification-email`).
- **Ca tái hiện / case test cần có**: Với SMTP mock/sai hoặc trong môi trường test không SMTP thật, `POST /api/auth/register` vẫn trả 200 và `POST /api/auth/forgot-password` vẫn trả 200 `"Mail sent successfully. Please check your email."`.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-13]` — `DoctorResponse.isActive` dùng kiểu nguyên thủy `boolean` (nguy cơ Jackson serialize thành key `"active"`)
- **Nguồn**: `dto/response/DoctorResponse.java:48`; `mapper/DoctorMapper.java:36` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `DoctorResponse` khai báo `private boolean isActive;` với Lombok `@Getter`, sinh getter `public boolean isActive()`. Các DTO Staff khác (`AdministratorResponse`, `ReceptionistResponse`, `TechnicianResponse`, `PharmacistResponse`, `AccountantResponse`) và `AccountResponse`/`PatientResponse` đều dùng `private Integer isActive;`, sinh `getIsActive()` → key `"isActive"`. Riêng `SpecialtyResponse`, `ConsultationFeeResponse`, `LabTestResponse`, `MedicalServiceResponse`, `MedicineResponse`, `MedicineLotResponse`, `PrescriptionResponse` khai báo `private boolean active;` → key `"active"`.
- **Vì sao bất thường**: Theo quy ước JavaBeans/Jackson mặc định, `boolean isActive()` có thể bị serialize thành `"active"` thay vì `"isActive"` dù tên field trong Java là `isActive`.
- **Endpoint/module bị ảnh hưởng**: `Staff` (`GET/POST/PUT /api/doctors*`).
- **Ca tái hiện / case test cần có**: Gọi `GET /api/doctors` trên Java baseline trong **#18** để chốt chính xác key JSON thực tế là `"active"` hay `"isActive"`.
- **Quyết định & tình trạng**: **Chưa xác minh runtime** — bàn giao #18 đo trực tiếp từ Jackson runtime trước khi chốt expected test cho #20/#31.

---

### `QUIRK-NEW [QN-14]` — `AdmissionServiceImpl#create` không kiểm tra `conclusionType == ADMISSION_REQUIRED` và không kiểm tra `patientId` khớp `medicalRecord.patient`
- **Nguồn**: `service/impl/AdmissionServiceImpl.java:76-115`; `service/impl/MedicalRecordServiceImpl.java:163-168` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `AdmissionServiceImpl#create` chỉ kiểm tra `medicalRecord.getStatus() != MedicalRecordStatus.COMPLETED` (`:86`), hoàn toàn không gọi `MedicalRecordService#validateEligibleForAdmission` (nơi kiểm tra `conclusionType != ADMISSION_REQUIRED`) và không kiểm tra `request.getPatientId()` có trùng `medicalRecord.getPatient().getPatientId()` hay không. Ngoài ra, `getByPatientId` (`GET /api/patients/{patientId}/admissions`) không kiểm tra ownership khi caller là `ROLE_PATIENT`.
- **Vì sao bất thường**: Bệnh án kết luận `COMPLETED` (không yêu cầu nhập viện) vẫn tạo được yêu cầu nhập viện; `validateEligibleForAdmission` là dead code.
- **Endpoint/module bị ảnh hưởng**: `Admission` (`POST /api/admission-requests`, `GET /api/patients/{patientId}/admissions`).
- **Ca tái hiện / case test cần có**: Tạo `AdmissionRequest` cho một `MedicalRecord` đã `COMPLETED` có `conclusionType = COMPLETED` (hoặc `null`) → vẫn tạo thành công **201**.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-15]` — `POST /api/auth/change-password` không có token có thể trả 403 thay vì 401
- **Nguồn**: `config/SecurityConfig.java:76`; `controller/AuthController.java:93-95`; `exception/GlobalExceptionHandler.java:45-48` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `/api/auth/**` được `permitAll()` ở tầng HTTP filter chain (`SecurityConfig`), còn `AuthController#changePassword` đặt `@PreAuthorize("isAuthenticated()")` ở tầng method security. Khi request không có token đi vào `/api/auth/change-password`, `AnonymousAuthenticationToken` đi qua filter chain và bị `@PreAuthorize("isAuthenticated()")` từ chối bằng `AccessDeniedException` (hoặc `AuthorizationDeniedException` kế thừa `AccessDeniedException`), dẫn tới `GlobalExceptionHandler` trả **403** `"You do not have permission to perform this action"` thay vì 401.
- **Vì sao bất thường**: Các endpoint cần đăng nhập khác đều trả 401 khi thiếu token, riêng `change-password` nằm dưới `/api/auth/**`. *(Lưu ý: `RoleMiddleware.php:18-20` ở Laravel hiện trả 401 nếu `$principal === null` — cần #18 đo runtime Java để đối chiếu!)*
- **Endpoint/module bị ảnh hưởng**: `Auth` (`POST /api/auth/change-password`).
- **Ca tái hiện / case test cần có**: Gửi `POST /api/auth/change-password` không kèm header `Authorization` lên Java baseline ở **#18** để xác nhận status thực (403 hay 401).
- **Quyết định & tình trạng**: **Chờ xác minh runtime trong #18**.

---

### `QUIRK-NEW [QN-16]` — `MedicineController`, `MedicineLotController` và phần lớn `AppointmentController` không có `@PreAuthorize`
- **Nguồn**: `controller/MedicineController.java:24-56`; `controller/MedicineLotController.java:25-61`; `controller/AppointmentController.java:35-75` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  - `MedicineController` (5 endpoint) và `MedicineLotController` (5 endpoint) không có bất kỳ `@PreAuthorize` nào — mọi user đã đăng nhập (kể cả `PATIENT`, `TECHNICIAN`) đều có thể tạo/sửa/xóa thuốc và lô thuốc.
  - `AppointmentController` chỉ có `@PreAuthorize("hasRole('RECEPTIONIST')")` ở `walk-in` và `confirm-payment-manual`; 6 endpoint (`POST`, `GET`, `GET/{id}`, `check-in`, `start`, `cancel`) chỉ cần token hợp lệ và không kiểm tra ownership/role trong `AppointmentServiceImpl`.
- **Vì sao bất thường**: Thiếu phân quyền theo vai trò trên nghiệp vụ kho thuốc và chuyển trạng thái lịch hẹn.
- **Endpoint/module bị ảnh hưởng**: `Pharmacy` (`Medicine`, `MedicineLot`), `Appointment`.
- **Ca tái hiện / case test cần có**: Dùng token `PATIENT` gọi `POST /api/medicines`, `POST /api/appointments/{id}/check-in`, `POST /api/appointments/{id}/start` → không bị 403.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-17]` — Khác biệt validation và mapping giữa 6 controller của module `Staff`
- **Nguồn**: `dto/request/DoctorRequest.java:44`, `AdministratorRequest.java:19`, `AccountantRequest.java:13-35`, `PharmacistRequest.java:13-39`, `ReceptionistRequest.java:13-31`, `TechnicianRequest.java:13-38`; `service/impl/*ServiceImpl.java` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `DoctorRequest.experience` là `String`, trong khi `AccountantRequest`, `PharmacistRequest`, `TechnicianRequest` dùng `Integer` với `@Min(0)`.
  2. `AdministratorRequest` không có `@NotNull` trên `accountId` → `POST /api/administrators` thiếu `accountId` sẽ truyền `null` vào `accountRepository.findById(null)` và ném `InvalidDataAccessApiUsageException` → **500**.
  3. `ReceptionistServiceImpl#create`, `TechnicianServiceImpl#create`, `PharmacistServiceImpl#create` không kiểm tra `existsByIdentityNum` / `existsByLicenseNum` / `existsByAccount_AccountId` hay `account.isActive` ở tầng service (để DB constraint ném `DataIntegrityViolationException` → **400**), khác với `DoctorServiceImpl` và `AdministratorServiceImpl` (ném `DuplicateResourceException` → **409**). Còn `update(...)` theo ID của `Receptionist`, `Technician`, `Pharmacist`, `Accountant` cũng không check trùng `identityNum`/`licenseNum` (chỉ `updateMe` có check bằng `RuntimeException` → **500**).
  4. `AccountantController` không có endpoint `POST /api/accountants`.
  5. `DoctorMapper` và `AdministratorMapper` normalize `gender` sang uppercase (`MALE|FEMALE|OTHER`); `ReceptionistMapper`, `TechnicianMapper`, `PharmacistMapper`, `AccountantMapper` giữ nguyên case của request.
- **Vì sao bất thường**: 6 actor thuộc cùng module Staff nhưng xử lý lỗi trùng, kiểu dữ liệu, và chuẩn hóa khác hẳn nhau.
- **Endpoint/module bị ảnh hưởng**: `Staff` (41 endpoints).
- **Ca tái hiện / case test cần có**: Test từng actor theo đúng rule riêng của actor đó (xem `ENDPOINTS.md`).
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-18]` — Bất đối xứng giữa `LabTestRequest` và `MedicalServiceRequest` (và status 200 trên `POST`)
- **Nguồn**: `controller/LabTestRequestController.java:33, 71`, `controller/MedicalServiceRequestController.java:32, 63`, `controller/AuthController.java:34`; `service/impl/LabTestRequestServiceImpl.java:68-76, 124, 163`, `service/impl/MedicalServiceRequestServiceImpl.java:72-78, 132, 167, 188-197` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `LabTestRequestServiceImpl#createRequest` **không** kiểm tra `labTest.getIsActive() == 1`, còn `MedicalServiceRequestServiceImpl#createRequest` **có** kiểm tra và ném 400 `"Medical service <name> is not active"`.
  2. Tạo trùng result: `LabTestRequestServiceImpl#createResult` ném `DuplicateResourceException` (**409**), còn `MedicalServiceRequestServiceImpl#createResult` ném `BusinessException` (**400**) cùng message `"Result already exists for this request"`.
  3. `LabTestRequestServiceImpl#createResult` chỉ có `@PreAuthorize("hasRole('TECHNICIAN')")` (`ADMIN` bị **403** theo QUIRK-01), còn `MedicalServiceRequestServiceImpl#createResult` có `hasAnyRole('ADMIN', 'TECHNICIAN')`. Tương tự `GET /api/lab-test-requests/{requestId}/results` chỉ có `DOCTOR, TECHNICIAN, PATIENT` (thiếu `ADMIN` trực tiếp nhưng `ADMIN` qua được nhờ `ROLE_DOCTOR`/`ROLE_PATIENT` ở QUIRK-01), còn `GET /api/medical-service-requests/{requestId}/results` lại thiếu `TECHNICIAN`.
  4. `LabTestRequest` và `MedicalServiceRequest` trả HTTP **200** (không phải 201) cho cả `POST` tạo request và `POST` tạo result (bọc trong `ApiResponse.success(...)`); `AuthController#register` cũng trả **200**.
  5. Khi một MR có ≥ 2 request (lab hoặc service), sau khi nhập kết quả cho request cuối cùng thì `completeIfReady` chuyển MR sang `COMPLETED`. Từ lúc đó trở đi, mọi lời gọi `PUT /api/lab-test-results/{id}` hay `PUT /api/medical-service-results/{id}` đều bị `validateCanUpdateRequest` từ chối với **400** `"Requests can only be updated after medical record payment is recorded"` vì MR không còn ở `IN_PROGRESS`!
  6. `LabTestRequestServiceImpl#getRequests` và `MedicalServiceRequestServiceImpl#getRequests`: khi có `medRecordId` thì trả cả request `UNPAID`, khi không có `medRecordId` thì lọc bắt buộc `paymentStatus = PAID`.
- **Vì sao bất thường**: Hai module cận lâm sàng gần như song sinh nhưng khác mã status 409 vs 400, khác check `isActive`, và tự khóa khả năng sửa result ngay khi hoàn tất tự động.
- **Endpoint/module bị ảnh hưởng**: `LabTestRequest` (10 endpoints), `MedicalServiceRequest` (9 endpoints), `Auth` (`POST /api/auth/register`).
- **Ca tái hiện / case test cần có**: Đã liệt kê từng nhánh trong #19 và `ENDPOINTS.md`.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-19]` — `Patient` và `PatientInsurance`: lọc active lệch ở `/me` và update bỏ qua `patientId`
- **Nguồn**: `service/impl/PatientServiceImpl.java:29-31, 56, 72, 92-111, 113-120`; `service/impl/PatientInsuranceServiceImpl.java:52-86`; `mapper/PatientInsuranceMapper.java:42` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `PatientServiceImpl#getAll` và `findOrThrow` lọc `isActive == 1`, nhưng `getMe` và `updateMe` tìm bằng `findByAccount_Email(email)` không lọc `isActive == 1`.
  2. `PatientServiceImpl#create` và `update` kiểm tra trùng `identityNum` khi `!= null` (nên `""` vẫn chạy query check trùng; riêng `updateMe` kiểm tra `!= null && !isBlank()`). Lưu ý Oracle coi chuỗi rỗng `""` là `NULL` (cần đo runtime #18/#10 khi chuyển MySQL).
  3. `PatientInsuranceRequest` bắt buộc `@NotNull patientId` cả khi `PUT /api/patient-insurances/{id}`, nhưng `PatientInsuranceMapper#updateEntityFromRequest` bỏ qua không đổi `patient`.
  4. `PatientInsuranceServiceImpl#create` đặt mặc định `status = "ACTIVE"` khi `request.getStatus() == null`, nhưng `request.getStatus()` không validate danh sách giá trị hợp lệ ở DTO (nếu DB có CHECK constraint hoặc không).
- **Endpoint/module bị ảnh hưởng**: `Patient` (12 endpoints).
- **Ca tái hiện / case test cần có**: `PUT /api/patient-insurances/{id}` truyền `patientId` khác → vẫn giữ `patientId` ban đầu trong response.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source; lưu ý ảnh hưởng Oracle empty string → NULL cho #18.

---

### `QUIRK-NEW [QN-20]` — Khác biệt 3 webhook SePay và dữ liệu transaction walk-in vs manual
- **Nguồn**: `controller/AppointmentController.java:84-200`; `controller/PaymentRecordController.java:60-116`; `service/impl/AppointmentServiceImpl.java:143-156, 250-294, 324-338, 649-726`; `service/impl/PaymentRecordServiceImpl.java:213-318, 336-344, 383-491` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `/api/appointments/sepay/webhook` đọc `content` → `description` → `code` theo thứ tự ưu tiên regex `MR-\d+` → `PR-\d+` → `APT-[A-Z0-9]+` → `DK\d+` rồi định tuyến sang `PaymentRecordService` hoặc `AppointmentService`.
  2. Nếu gọi thẳng `/api/payment-records/medical-records/sepay/webhook` hoặc `/api/payment-records/prescriptions/sepay/webhook` với trường `code` chỉ chứa toàn chữ số (vd `"123"`), service tự ghép thành `"MR-123"` / `"PR-123"`. Trong khi đó `AppointmentServiceImpl#extractAppointmentCode` không tự ghép `APT-`/`DK` cho chuỗi toàn số mà tìm `findByAppointmentCodeForUpdate("123")` → 404.
  3. `AppointmentController#createWalkInPaidAppointment` tạo `PaymentTransaction` với `transferType = "cash"`, `content/description/rawData = request.getNote()`; còn `confirmManualPayment` đặt `transferType = "in"`, `content = "manual"`, `description = "Manual payment confirmed by receptionist: " + note`, `rawData = "{}"`.
  4. Header secret ở controller chỉ strip đúng prefix `"Apikey "` (phân biệt hoa thường, dài 7 ký tự) rồi `trim()`, khác với `JwtFilter` (strip `"Bearer "` không phân biệt hoa thường).
  5. Hai endpoint webhook trong `PaymentRecordController` không kiểm tra `Appointment` hay `parseTransactionDate` như `AppointmentServiceImpl`; `PaymentRecordServiceImpl` gán `transactionDate = paymentRecord.getPaidAt()` (lúc server xử lý webhook) và `rawData = request.getContent()`.
- **Endpoint/module bị ảnh hưởng**: `Appointment` (`POST /api/appointments/walk-in`, `POST /api/appointments/{id}/confirm-payment-manual`, `POST /api/appointments/sepay/webhook`), `Payment` (`POST /api/payment-records/medical-records/sepay/webhook`, `POST /api/payment-records/prescriptions/sepay/webhook`).
- **Ca tái hiện / case test cần có**: Gửi webhook `MR-1` vào `/api/appointments/sepay/webhook` (định tuyến thành công sang MR); gửi `code: "123"` vào `/api/payment-records/medical-records/sepay/webhook` vs `/api/appointments/sepay/webhook`; kiểm tra header `Apikey <secret>` vs `apikey <secret>`.
- **Quyết định & tình trạng**: **Giữ nguyên** (được tách riêng cho Issue #21). Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-21]` — `POST /api/rooms/{roomId}/beds` bỏ qua `status` và `PUT /api/beds/{id}` dùng `String status`
- **Nguồn**: `dto/request/BedRequest.java:17`; `service/impl/BedServiceImpl.java:46-71` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `BedRequest.status` là `String` không có validation. `addBed` bỏ qua `request.getStatus()` và luôn đặt `BedStatus.AVAILABLE`. `updateBed` gọi `Bed.BedStatus.valueOf(request.getStatus().toUpperCase())` khi `status` khác null/blank → nếu sai enum sẽ ném `IllegalArgumentException` → **500** `"An unexpected error occurred: No enum constant ..."` thay vì **400** `HttpMessageNotReadableException`.
- **Endpoint/module bị ảnh hưởng**: `Facility` (`POST /api/rooms/{roomId}/beds`, `PUT /api/beds/{id}`).
- **Ca tái hiện / case test cần có**: `POST /api/rooms/{id}/beds` với `{"price": 100000, "status": "OCCUPIED"}` → vẫn tạo `status: "AVAILABLE"`; `PUT /api/beds/{id}` với `status: "INVALID"` → **500**.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-22]` — `RoomServiceImpl` pha trộn `RuntimeException` (500) và `BusinessException` (400) cho validation chuyên khoa
- **Nguồn**: `service/impl/RoomServiceImpl.java:94-102, 130-140` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: Khi `specialtyId != null`, nếu `roomTypeName` không phải `"Phòng khám"` (ignoreCase) hoặc không tìm thấy `specialtyId`, service ném `BusinessException` (**400**). Các lỗi not-found/duplicate khác trong cùng `RoomServiceImpl` đều ném `RuntimeException` (**500**).
- **Endpoint/module bị ảnh hưởng**: `Facility` (`POST /api/rooms`, `PUT /api/rooms/{id}`).
- **Ca tái hiện / case test cần có**: Tạo phòng với `roomType` không phải `"Phòng khám"` và có `specialtyId` → **400** `"Chỉ loại phòng 'Phòng khám' mới được phép chọn chuyên khoa"`; tạo phòng với `roomTypeId` không tồn tại → **500** `"An unexpected error occurred: Room type not found with id: ..."`.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-23]` — `DoctorSchedule` / `LocalDateTime` / phân trang và khác biệt phụ giữa các list endpoint
- **Nguồn**: `service/impl/PatientServiceImpl.java:30`, `service/impl/DoctorServiceImpl.java:37` (và 5 staff khác); `service/impl/DoctorScheduleServiceImpl.java:73-80` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  1. `GET /api/patients` (`Page`) lọc `isActive = 1`, trong khi `GET /api/doctors`, `/administrators`, `/receptionists`, `/technicians`, `/pharmacists`, `/accountants` (`Page`) gọi `findAll(pageable)` (trả cả bản ghi `isActive = 0`).
  2. `DoctorScheduleRepository#findAllByFilters` có `order by ds.scheduleDate desc, ds.shift asc`, nhưng `DoctorScheduleServiceImpl#getAll` sort lại trên Java stream bằng `scheduleDate asc, shift.ordinal() asc, doctorId asc` — nên thứ tự cuối là ngày tăng dần (`MORNING` rồi `AFTERNOON`, rồi `doctorId`).
  3. Serialization `LocalDateTime` của Jackson (có thể chứa fractional seconds `.SSSSSSSSS` tùy giá trị DB/JDK so với `JavaDate` `yyyy-MM-ddTHH:mm:ss` trong `shared`) cần xác minh trực tiếp trên Java baseline ở #18.
- **Endpoint/module bị ảnh hưởng**: `Staff`, `Patient`, `Scheduling`, toàn hệ thống (date formatting).
- **Quyết định & tình trạng**: **Giữ nguyên**; riêng format fractional seconds của `LocalDateTime` cần #18 đo từ Java runtime.

---

### `QUIRK-NEW [QN-24]` — `getRequests` của `LabTestRequest` và `MedicalServiceRequest` đổi điều kiện lọc `PAID` theo sự có mặt của `medRecordId`
- **Nguồn**: `service/impl/LabTestRequestServiceImpl.java:99-111`; `service/impl/MedicalServiceRequestServiceImpl.java:115-127` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**:
  - Khi query có `medRecordId != null` (kèm hoặc không kèm `status`), service trả **tất cả** request thuộc hồ sơ đó (kể cả `paymentStatus = UNPAID`).
  - Khi `medRecordId == null` (kèm hoặc không kèm `status`), service ép lọc `paymentStatus = PaymentStatus.PAID`.
  - Ngoài ra, `MedicalServiceRequestServiceImpl#getRequests` (`:115`) và `#getResultByRequestId` (`:200`) không gắn `@Transactional(readOnly = true)`, khác với `LabTestRequestServiceImpl`.
- **Vì sao bất thường**: Cùng một endpoint danh sách `GET /api/lab-test-requests` và `GET /api/medical-service-requests` nhưng filter ẩn `paymentStatus = PAID` chỉ kích hoạt khi vắng `medRecordId`.
- **Endpoint/module bị ảnh hưởng**: `LabTestRequest` (`GET /api/lab-test-requests`), `MedicalServiceRequest` (`GET /api/medical-service-requests`).
- **Ca tái hiện / case test cần có**:
  - Tạo request `UNPAID`: gọi `GET /api/lab-test-requests` (không `medRecordId`) → không thấy; gọi `GET /api/lab-test-requests?medRecordId={id}` → có trong danh sách. Tương tự với `GET /api/medical-service-requests`.
- **Quyết định & tình trạng**: **Giữ nguyên**. Xác minh tĩnh từ source.

---

### `QUIRK-NEW [QN-25]` — Lỗi chuyển đổi query/path param và thiếu query param rơi vào `GlobalExceptionHandler#handleGeneral` (500)
- **Nguồn**: `exception/GlobalExceptionHandler.java:20-76` (commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`)
- **Hành vi hiện tại**: `GlobalExceptionHandler` có `@Order(Ordered.HIGHEST_PRECEDENCE)`, **không** kế thừa `ResponseEntityExceptionHandler` và chỉ khai báo handler cho 8 loại ngoại lệ cụ thể cộng `@ExceptionHandler(Exception.class)`. Do đó các ngoại lệ của Spring MVC như `MethodArgumentTypeMismatchException` (ví dụ `fromDate=bad-date` hoặc `ownerType=INVALID` trên `GET /api/reports/revenue`), `MissingServletRequestParameterException` (thiếu `token` trên `GET/POST /api/auth/register/verification-email`), `MissingServletRequestPartException` rơi vào `handleGeneral(Exception)` → **500** `text/plain`: `"An unexpected error occurred: <message>"`.
- **Vì sao bất thường**: Sai định dạng JSON body (`HttpMessageNotReadableException`) trả **400** text, nhưng sai định dạng query/path param hoặc thiếu query param bắt buộc lại trả **500** text.
- **Endpoint/module bị ảnh hưởng**: Toàn hệ thống các endpoint có `@RequestParam`/`@PathVariable` kiểu `LocalDate`, `enum`, `Long` hoặc `required = true` (điển hình `GET /api/reports/revenue`, `GET/POST /api/auth/register/verification-email`, `GET /api/doctor-schedules`, `GET /api/appointments`, `GET /api/medical-records`, `GET /api/lab-test-requests`, `GET /api/medical-service-requests`, `GET /api/payment-records`).
- **Ca tái hiện / case test cần có**:
  - `GET /api/reports/revenue?fromDate=not-a-date` và `GET /api/reports/revenue?ownerType=INVALID` → kiểm chứng runtime #18 nhận **500** `"An unexpected error occurred: ..."`.
  - `POST /api/auth/register/verification-email` không kèm `?token=...` → kiểm chứng runtime #18 nhận **500** `"An unexpected error occurred: ..."`.
- **Quyết định & tình trạng**: **Giữ nguyên theo hành vi Java thực tế**; cần xác minh runtime trực tiếp trong **#18**.
