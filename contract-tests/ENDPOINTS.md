# Ma trận Inventory & Hợp đồng 194 API (Java Baseline)

## 1. Baseline & Phương pháp kiểm kê

- **Java baseline repository**: `healthcare-management-system`
- **Java baseline commit**: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`
- **Laravel repo đối chiếu khi kiểm kê**: `IS217-healthcare-manegement-system` (commit `a7b7a995bc448202eec069c9c4abaa4ba45b7686`)
- **Phương pháp kiểm kê**: Kiểm kê tĩnh toàn bộ source Java tại commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8` gồm:
  - Toàn bộ 35 controller trong `controller/*.java` (ghép `@RequestMapping` cấp class và `@GetMapping`/`@PostMapping`/`@PutMapping`/`@PatchMapping`/`@DeleteMapping` cấp method).
  - Toàn bộ `config/SecurityConfig.java`, `security/JwtFilter.java`, `security/JwtServiceImpl.java`, `exception/GlobalExceptionHandler.java`.
  - Toàn bộ 37 `service/impl/*.java`, 36 `repository/*.java`, 30 `mapper/*.java`, `dto/request/*.java`, `dto/response/*.java`, `entity/*.java`, `entity/enums/*.java`, `scheduler/*.java`, và Flyway migrations `V1__...`–`V32__...`.
- **Phạm vi kiểm chứng**:
  - Đã kiểm chứng tĩnh 100% từ source (không có placeholder, không dùng swagger/docs cũ làm chân lý).
  - **Chưa chạy Java/Oracle runtime** trong task #17 (không dựng server hay database trong task kiểm kê tĩnh này). Các điểm phụ thuộc runtime (Jackson `DoctorResponse.isActive`, `LocalDateTime` fractional seconds, unauthenticated `POST /api/auth/change-password`, behavior trên Oracle) được đánh dấu rõ để **#18** đo trực tiếp.
- **Quy ước đếm**:
  - `OPTIONS /**` là rule CORS/Security chung (`SecurityConfig.java:75`), **không** đếm thành endpoint controller.
  - `AppointmentPaymentReservationScheduler`, `MedicalRecordBillingService`, `MedicalRecordWorkflowService`, `EmailService` là thành phần nội bộ không lộ HTTP endpoint, **không** đếm vào 194 endpoint.
  - `GET` và `POST /api/auth/register/verification-email` là 2 endpoint riêng (`EP-074`, `EP-075`).
  - Controller có base path `/api` (`BedController`, `AdmissionController`) được ghép đầy đủ (`EP-032`..`EP-035`, `EP-186`..`EP-193`).
  - 194 là số cặp `HTTP Method + Full Path`, **không** đồng nhất với số lượng test case (mỗi endpoint có nhiều nhánh pass/lỗi/auth/state).

---

## 2. Hợp đồng chung toàn hệ thống

### 2.1 Xác thực & Phân quyền (`SecurityConfig.java`, `JwtFilter.java`)
- **Public (không cần token)** (`SecurityConfig.java:65-76`):
  - `/api/auth/**` (lưu ý `POST /api/auth/change-password` có `@PreAuthorize("isAuthenticated()")`)
  - `POST /api/appointments/sepay/webhook`
  - `POST /api/payment-records/medical-records/sepay/webhook`
  - `POST /api/payment-records/prescriptions/sepay/webhook`
  - `OPTIONS /**`
  - Non-API: `/swagger-ui.html`, `/swagger-ui/**`, `/v3/api-docs/**`, `/revenue-report-mock.html`, `/error`
- **Tất cả `/api/**` còn lại**: yêu cầu authenticated token (`.anyRequest().authenticated()` tại `SecurityConfig.java:78`).
- **401 Unauthorized** (`Content-Type: text/plain`, `SecurityConfig.java:80-91` + `JwtFilter.java:45-90`):
  - Thiếu hoặc rỗng header `Authorization`: `Missing Authorization Bearer token`
  - Header không bắt đầu bằng `Bearer ` (ignoreCase): `Authorization header must start with Bearer`
  - Sau `Bearer ` là chuỗi rỗng/blank (sau `normalizeToken`): `Bearer token is blank`
  - Token sai chữ ký / hết hạn: `Invalid or expired token`
  - Lỗi đọc claim (`accountId` thiếu/sai kiểu...): `Cannot read authentication data from token: <ex.getMessage()>`
  - Fallback nếu không có `authError`: `Authentication required; uri=<uri>; authorizationHeaderPresent=<true|false>; securityContextAuthentication=<true|false>`
- **403 Forbidden** (`Content-Type: text/plain`, `SecurityConfig.java:92-96` + `GlobalExceptionHandler.java:45-48`):
  - `You do not have permission to perform this action`
- **Mở rộng quyền `ADMIN` (`QUIRK-01`, `JwtFilter.java:114-126`)**:
  - `ROLE_ADMIN` nhận thêm `ROLE_RECEPTIONIST`, `ROLE_DOCTOR`, `ROLE_PATIENT`, `ROLE_ACCOUNTANT` (**không** có `ROLE_TECHNICIAN`, `ROLE_PHARMACIST`).

### 2.2 Bản đồ Exception → HTTP Status & Body (`GlobalExceptionHandler.java:24-75`)

| Exception Java | HTTP Status | Content-Type | Body |
|---|---:|---|---|
| `ResourceNotFoundException` | 404 | `text/plain` | `ex.getMessage()` |
| `DuplicateResourceException` | 409 | `text/plain` | `ex.getMessage()` |
| `ObjectOptimisticLockingFailureException` | 409 | `text/plain` | `Data was changed by another transaction, please try again` |
| `BusinessException` | 400 | `text/plain` | `ex.getMessage()` |
| `DataIntegrityViolationException` | 400 | `text/plain` | `Request violates database constraints. Please check unique fields, enum values and data types` |
| `MethodArgumentNotValidException` | 400 | `application/json` | `{"<field>": "<message>"}` (lồng dùng `details[0].<field>`) |
| `HttpMessageNotReadableException` | 400 | `text/plain` | `Invalid request body. Please check JSON syntax and date format yyyy-MM-dd` |
| `AccessDeniedException` | 403 | `text/plain` | `You do not have permission to perform this action` |
| `Exception` (gồm `RuntimeException`, `IllegalArgumentException`) | 500 | `text/plain` | `An unexpected error occurred: <ex.getMessage()>` |

> **Lưu ý về lỗi query/path param & thiếu request param (`QUIRK-NEW [QN-25]`)**: `GlobalExceptionHandler` (`@Order(Ordered.HIGHEST_PRECEDENCE)`) **không** kế thừa `ResponseEntityExceptionHandler` và không có handler riêng cho `MethodArgumentTypeMismatchException` (sai kiểu/định dạng `@RequestParam` `LocalDate`, `enum`, `Long` hoặc `@PathVariable`), `MissingServletRequestParameterException`, `MissingServletRequestPartException`. Do đó theo source, các lỗi này rơi vào `@ExceptionHandler(Exception.class)` → **500** `text/plain`: `"An unexpected error occurred: <ex.getMessage()>"` (phân biệt với lỗi parse JSON body `HttpMessageNotReadableException` → **400** `text/plain`). Cần xác nhận trực tiếp trên Java runtime ở **#18**.

### 2.3 Validation, JSON, Ngày giờ & Phân trang
- **Thứ tự parse & validate**: Jackson parse JSON sang DTO trước (`HttpMessageNotReadableException` → **400 `text/plain`** `"Invalid request body. Please check JSON syntax and date format yyyy-MM-dd"` nếu sai JSON, sai kiểu số/enum, sai ngày `yyyy-MM-dd`), sau đó mới chạy Jakarta `@Valid` (`MethodArgumentNotValidException` → **400 `application/json`** `{"<field>": "<message>"}`). Field không có trong DTO bị bỏ qua (Jackson mặc định trong Spring Boot bỏ qua unknown properties hoặc có `@JsonIgnoreProperties(ignoreUnknown = true)`).
- **Quy ước ghi ngắn trong mục 6**: Với mọi endpoint nhận `@Valid @RequestBody`, ký hiệu `` `400` validation `` luôn có nghĩa là **400 `application/json`** `{"<field>": "<message>"}`, và các endpoint có `@RequestBody` đều có thêm nhánh **400 `text/plain`** `"Invalid request body. Please check JSON syntax and date format yyyy-MM-dd"` khi body JSON hỏng hoặc sai kiểu/định dạng.
- **JSON null & Enum & BigDecimal**: Các field null vẫn giữ key với giá trị `null`; Enum trả tên chuỗi (`"PENDING"`); `BigDecimal` trả số JSON.
- **Ngày giờ**: `LocalDate` dạng `"yyyy-MM-dd"`; `LocalDateTime` chuẩn hợp đồng `"yyyy-MM-ddTHH:mm:ss"` không timezone (xác minh fractional seconds trên Java runtime tại #18).
- **Pageable (`Page<T>`)**: Query params mặc định của Spring Data Web: `page` (mặc định `0`, đếm từ 0), `size` (mặc định `20`), `sort=field,asc|desc` (lặp được nhiều lần; `field` là tên thuộc tính entity Java).
- **`ApiResponse<T>` envelope**: `{ "success": true, "message": "Success", "data": <T> }` — chỉ dùng ở `LabTestRequestController`, `LabTestResultController`, `MedicalServiceRequestController`, `MedicalServiceResultController` (trừ `download-pdf`).

---

## 3. Bảng tổng hợp theo Module / Controller (35 Controller / 194 Endpoint)

| Module | Người | Issue GĐ2 | Contract Test | Controller | Số EP | Dải mã |
|---|---|---:|---|---|---:|---|
| `Rbac` | Người 2 | #25 | #20 | `RoleController` | 5 | `EP-001`..`EP-005` |
| `Rbac` | Người 2 | #25 | #20 | `PermissionController` | 5 | `EP-006`..`EP-010` |
| `Rbac` | Người 2 | #25 | #20 | `RolePermissionController` | 3 | `EP-011`..`EP-013` |
| `Rbac` | Người 2 | #25 | #20 | `AccountPermissionController` | 3 | `EP-014`..`EP-016` |
| `Facility` | Người 2 | #24 | #20 | `BranchController` | 5 | `EP-017`..`EP-021` |
| `Facility` | Người 2 | #24 | #20 | `RoomTypeController` | 5 | `EP-022`..`EP-026` |
| `Facility` | Người 2 | #24 | #20 | `RoomController` | 5 | `EP-027`..`EP-031` |
| `Facility` | Người 2 | #24 | #20 | `BedController` | 4 | `EP-032`..`EP-035` |
| `Catalog` | Người 2 | #26 | #20 | `SpecialtyController` | 5 | `EP-036`..`EP-040` |
| `Catalog` | Người 2 | #26 | #20 | `LabTestController` | 5 | `EP-041`..`EP-045` |
| `Catalog` | Người 2 | #26 | #20 | `MedicalServiceController` | 5 | `EP-046`..`EP-050` |
| `Catalog` | Người 2 | #26 | #20 | `ConsultationFeeController` | 5 | `EP-051`..`EP-055` |
| `Pharmacy` | Người 2 | #27 | #20 | `MedicineController` | 5 | `EP-056`..`EP-060` |
| `Pharmacy` | Người 2 | #28 | #20 | `MedicineLotController` | 5 | `EP-061`..`EP-065` |
| `Pharmacy` | Người 2 | #43 | #20 | `PrescriptionController` | 7 | `EP-066`..`EP-072` |
| `Auth` | Người 3 | #29 | #20 | `AuthController` | 8 | `EP-073`..`EP-080` |
| `Account` | Người 3 | #30 | #20 | `AccountController` | 6 | `EP-081`..`EP-086` |
| `Staff` | Người 3 | #31 | #20 | `DoctorController` | 7 | `EP-087`..`EP-093` |
| `Staff` | Người 3 | #32 | #20 | `AdministratorController` | 7 | `EP-094`..`EP-100` |
| `Staff` | Người 3 | #33 | #20 | `ReceptionistController` | 7 | `EP-101`..`EP-107` |
| `Staff` | Người 3 | #34 | #20 | `TechnicianController` | 7 | `EP-108`..`EP-114` |
| `Staff` | Người 3 | #35 | #20 | `PharmacistController` | 7 | `EP-115`..`EP-121` |
| `Staff` | Người 3 | #36 | #20 | `AccountantController` | 6 | `EP-122`..`EP-127` |
| `Patient` | Người 3 | #37 | #20 | `PatientController` | 8 | `EP-128`..`EP-135` |
| `Patient` | Người 3 | #38 | #20 | `PatientInsuranceController` | 4 | `EP-136`..`EP-139` |
| `Payment` | Người 3 | #44 | #20 | `PaymentRecordController` | 6 | `EP-140`..`EP-145` |
| `Scheduling` | Người 1 | #11 | #19 | `DoctorScheduleController` | 6 | `EP-146`..`EP-151` |
| `Appointment` | Người 1 | #12, #13 | #19 | `AppointmentController` | 9 | `EP-152`..`EP-160` |
| `MedicalRecord` | Người 4 | #39 | #19 | `MedicalRecordController` | 6 | `EP-161`..`EP-166` |
| `LabTestRequest` | Người 4 | #40 | #19 | `LabTestRequestController` | 9 | `EP-167`..`EP-175` |
| `LabTestRequest` | Người 4 | #40 | #19 | `LabTestResultController` | 1 | `EP-176` |
| `MedicalServiceRequest` | Người 4 | #41 | #19 | `MedicalServiceRequestController` | 8 | `EP-177`..`EP-184` |
| `MedicalServiceRequest` | Người 4 | #41 | #19 | `MedicalServiceResultController` | 1 | `EP-185` |
| `Admission` | Người 4 | #42 | #19 | `AdmissionController` | 8 | `EP-186`..`EP-193` |
| `Report` | Người 4 | #45 | #19 | `RevenueReportController` | 1 | `EP-194` |
| **Tổng cộng** | | | | **35 controller duy nhất** | **194** | **145 (#20) + 49 (#19)** |

---

## 4. Tham chiếu Schema Request DTO & Validation (nguồn `dto/request/*.java`)

> Mọi constraint không ghi `message = "..."` dùng message mặc định tiếng Anh của Hibernate Validator (vd: `@Size(max = 100)` → `"size must be between 0 and 100"`).

- **`RoleRequest`**: `roleName` (`String`, `@NotBlank("Role name is required")`, `@Size(max=100)` mặc định), `description` (`String`, optional).
- **`PermissionRequest`**: `permissionName` (`String`, `@NotBlank("Permission name is required")`, `@Size(max=100)` mặc định), `detail` (`String`, optional).
- **`RolePermissionRequest`**: `roleId` (`Long`, `@NotNull("Role ID is required")`), `permissionId` (`Long`, `@NotNull("Permission ID is required")`).
- **`AccountPermissionRequest`**: `accountId` (`Long`, `@NotNull("Account ID is required")`), `permissionId` (`Long`, `@NotNull("Permission ID is required")`).
- **`BranchRequest`**: `branchName` (`String`, `@NotBlank("Tên chi nhánh không được để trống")`), `branchAddress` (`String`, `@NotBlank("Địa chỉ chi nhánh không được để trống")`), `branchHotline` (`String`, optional).
- **`RoomTypeRequest`**: `roomTypeName` (`String`, `@NotBlank("Tên loại phòng không được để trống")`, `@Size(max=100, "Tên loại phòng không được vượt quá 100 ký tự")`).
- **`RoomRequest`**: `roomCode` (`String`, `@NotBlank("Mã phòng không được để trống")`, `@Size(max=50, "Mã phòng không được vượt quá 50 ký tự")`), `position` (`String`, `@Size(max=200, "Vị trí không được vượt quá 200 ký tự")`), `note` (`String`, `@Size(max=500, "Ghi chú không được vượt quá 500 ký tự")`), `roomTypeId` (`Long`, `@NotNull("Loại phòng không được để trống")`), `branchId` (`Long`, `@NotNull("Chi nhánh không được để trống")`), `floor` (`Integer`, `@NotNull("Tầng không được để trống")`), `specialtyId` (`Long`, optional).
- **`BedRequest`**: `price` (`BigDecimal`, `@NotNull("Giá không được để trống")`, `@DecimalMin("0", "Giá trị tối thiểu là 0")`), `status` (`String`, optional — `QUIRK-NEW [QN-21]`).
- **`SpecialtyRequest`**: `specialtyCode` (`String`, `@NotBlank("Specialty code must not be blank")`, `@Size(max=50, "Specialty code must not exceed 50 characters")`), `specialtyName` (`String`, `@NotBlank("Specialty name must not be blank")`, `@Size(max=200, "Specialty name must not exceed 200 characters")`).
- **`LabTestRequest`**: `labTestName` (`String`, `@NotBlank("Lab test name must not be blank")`, `@Size(max=200, "Lab test name must not exceed 200 characters")`), `price` (`BigDecimal`, `@NotNull("Price must not be null")`, `@DecimalMin("0.00", "Price must be greater than or equal to 0")`).
- **`MedicalServiceRequest`**: `medicalServiceName` (`String`, `@NotBlank("Medical service name must not be blank")`, `@Size(max=200, "Medical service name must not exceed 200 characters")`), `price` (`BigDecimal`, `@NotNull("Price must not be null")`, `@DecimalMin("0.00", "Price must be greater than or equal to 0")`).
- **`ConsultationFeeRequest`**: `feeCode` (`String`, `@NotBlank("Fee code must not be blank")`, `@Size(max=50, "Fee code must not exceed 50 characters")`), `feeName` (`String`, `@NotBlank("Fee name must not be blank")`, `@Size(max=200, "Fee name must not exceed 200 characters")`), `specialtyId` (`Long`, `@NotNull("Specialty id must not be null")`), `price` (`BigDecimal`, `@NotNull("Price must not be null")`, `@DecimalMin("0.00", inclusive=true, "Price must be greater than or equal to 0")`).
- **`MedicineRequest`**: `medicineName` (`String`, `@NotBlank("Medicine name must not be blank")`, `@Size(max=200, "Medicine name must not exceed 200 characters")`), `activeIngredient` (`String`, `@Size(max=200, "Active ingredient must not exceed 200 characters")`), `unit` (`String`, `@NotBlank("Unit must not be blank")`, `@Size(max=50, "Unit must not exceed 50 characters")`), `description` (`String`, `@Size(max=500, "Description must not exceed 500 characters")`), `sellingPrice` (`BigDecimal`, optional).
- **`MedicineLotRequest`**: `medicineId` (`Long`, `@NotNull("Medicine id must not be null")`), `lotNumber` (`String`, `@NotBlank("Lot number must not be blank")`, `@Size(max=100, "Lot number must not exceed 100 characters")`), `manufacturingDate` (`LocalDate`, optional), `expiryDate` (`LocalDate`, `@NotNull("Expiry date must not be null")`), `quantity` (`Integer`, `@NotNull("Quantity must not be null")`, `@Min(0, "Quantity must be greater than or equal to 0")`), `importPrice` (`BigDecimal`, `@DecimalMin("0.00", "Import price must be greater than or equal to 0")`), `importDate` (`LocalDate`, optional).
- **`PrescriptionRequest`**: `medicalRecordId` (`Long`, `@NotNull("Medical record id must not be null")`), `note` (`String`, `@Size(max=1000, "Note must not exceed 1000 characters")`), `details` (`List<PrescriptionDetailRequest>`, `@Valid`, `@NotEmpty("Prescription details must not be empty")`).
  - **`PrescriptionDetailRequest`** (`details[i].*`): `medicineId` (`Long`, `@NotNull("Medicine id must not be null")`), `dosage` (`String`, `@NotBlank("Dosage must not be blank")`, `@Size(max=100, "Dosage must not exceed 100 characters")`), `frequency` (`String`, `@NotBlank("Frequency must not be blank")`, `@Size(max=100, "Frequency must not exceed 100 characters")`), `duration` (`String`, `@NotBlank("Duration must not be blank")`, `@Size(max=100, "Duration must not exceed 100 characters")`), `quantity` (`Integer`, `@NotNull("Quantity must not be null")`, `@Min(1, "Quantity must be greater than or equal to 1")`), `instruction` (`String`, `@Size(max=500, "Instruction must not exceed 500 characters")`).
- **`RegisterRequest`**: `email` (`String`, `@NotBlank("Email không được để trống")`, `@Email("Email không hợp lệ")`), `password` (`String`, `@NotBlank("Mật khẩu không được để trống")`, `@Pattern("^(?=.*[A-Z])(?=.*[0-9]).{8,}$", "Mật khẩu không đúng định dạng")`).
- **`AuthRequest`**: `email` (`String`, `@NotBlank("Email không được để trống")`, `@Email("Email không hợp lệ")`), `password` (`String`, `@NotBlank("Mật khẩu không được để trống")`).
- **`GoogleLoginRequest`**: `idToken` (`String`, `@NotBlank("ID Token không được để trống")`).
- **`ForgotPasswordRequest`**: `email` (`String`, `@Email("Email không hợp lệ")`).
- **`ResetPasswordRequest`**: `newPassword` (`String`, `@NotBlank("Mật khẩu mới không được để trống")`, `@Pattern("^(?=.*[A-Z])(?=.*[0-9]).{8,}$", "Mật khẩu không đúng định dạng")`), `confirmNewPassword` (`String`, `@NotBlank("Xác nhận mật khẩu mới không được để trống")`, `@Pattern("^(?=.*[A-Z])(?=.*[0-9]).{8,}$", "Mật khẩu không đúng định dạng")`).
- **`ChangePasswordRequest`**: `oldPassword` (`String`, `@NotBlank("Old password is required")`), `newPassword` (`String`, `@NotBlank("New password is required")`), `confirmNewPassword` (`String`, `@NotBlank("Confirm new password is required")`).
- **`AccountRequest`**: `email` (`String`, `@NotBlank("Email is required")`, `@Email("Invalid email format")`), `password` (`String`, optional ở DTO nhưng `@Pattern("^(?=.*[A-Z])(?=.*[0-9]).{8,}$", "Password must be at least 8 characters long, containing at least one uppercase letter and one number.")`), `roleId` (`Long`, `@NotNull("Role ID is required")`), `fullName` (`String`, optional).
- **`DoctorRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `licenseNum` (`String`, `@NotBlank("Số giấy phép hành nghề không được để trống")`), `identityNum` (`String`), `qualification` (`String`), `specialization` (`String`), `specialtyId` (`Long`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính chỉ được là MALE, FEMALE hoặc OTHER")`), `phone` (`String`), `address` (`String`), `dateOfBirth` (`LocalDate`, `@PastOrPresent("Ngày sinh không được lớn hơn hiện tại")`), `hireDate` (`LocalDate`, `@PastOrPresent("Ngày vào làm không được lớn hơn hiện tại")`), `experience` (`String`).
- **`AdministratorRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `identityNum` (`String`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính chỉ được là MALE, FEMALE hoặc OTHER")`), `phone` (`String`), `address` (`String`), `dateOfBirth` (`LocalDate`, `@PastOrPresent("Ngày sinh không được lớn hơn hiện tại")`), `hireDate` (`LocalDate`, `@PastOrPresent("Ngày vào làm không được lớn hơn hiện tại")`).
- **`ReceptionistRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `identityNum` (`String`, `@NotBlank("Số CCCD không được để trống")`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính không hợp lệ")`), `phone` (`String`), `address` (`String`), `dateOfBirth` (`LocalDate`, `@Past("Ngày sinh phải trong quá khứ")`), `hireDate` (`LocalDate`), `shift` (`String`).
- **`TechnicianRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `qualification` (`String`), `specialtyArea` (`String`), `licenseNum` (`String`), `identityNum` (`String`, `@NotBlank("Số CCCD không được để trống")`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính không hợp lệ")`), `phone` (`String`), `address` (`String`), `dateOfBirth` (`LocalDate`, `@Past("Ngày sinh phải trong quá khứ")`), `hireDate` (`LocalDate`), `experience` (`Integer`, `@Min(0, "Kinh nghiệm không được âm")`).
- **`PharmacistRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `qualification` (`String`), `licenseNum` (`String`, `@NotBlank("Số chứng chỉ hành nghề không được để trống")`), `identityNum` (`String`, `@NotBlank("Số CCCD không được để trống")`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính không hợp lệ")`), `phone` (`String`), `address` (`String`), `dateOfBirth` (`LocalDate`, `@Past("Ngày sinh phải trong quá khứ")`), `hireDate` (`LocalDate`), `experience` (`Integer`, `@Min(0, "Kinh nghiệm không được âm")`).
- **`AccountantRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `qualification` (`String`), `identityNum` (`String`, `@NotBlank("Số CCCD không được để trống")`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính không hợp lệ")`), `phone` (`String`), `address` (`String`), `dateOfBirth` (`LocalDate`, `@Past("Ngày sinh phải trong quá khứ")`), `hireDate` (`LocalDate`), `experience` (`Integer`, `@Min(0, "Kinh nghiệm không được âm")`).
- **`PatientRequest`**: `accountId` (`Long`), `fullName` (`String`, `@NotBlank("Họ tên không được để trống")`), `gender` (`String`, `@Pattern("(?i)MALE|FEMALE|OTHER", "Giới tính chỉ được là MALE, FEMALE hoặc OTHER")`), `dateOfBirth` (`LocalDate`, `@PastOrPresent("Ngày sinh không được lớn hơn hiện tại")`), `phone` (`String`), `address` (`String`), `identityNum` (`String`), `medicalHistory` (`String`), `allergy` (`String`).
- **`PatientInsuranceRequest`**: `patientId` (`Long`, `@NotNull("Patient ID không được để trống")`), `insuranceNum` (`String`, `@NotBlank("Số bảo hiểm không được để trống")`), `coveragePercent` (`BigDecimal`, `@NotNull("Tỷ lệ thanh toán không được để trống")`, `@DecimalMin("0", "Tỷ lệ thanh toán phải >= 0")`, `@DecimalMax("100", "Tỷ lệ thanh toán phải <= 100")`), `expiryDate` (`LocalDate`, `@NotNull("Ngày hết hạn không được để trống")`), `status` (`String`, optional).
- **`RecordMedicalRecordPaymentRequest`**: `receivedAmount` (`BigDecimal`, `@NotNull("Received amount is required")`, `@DecimalMin("0.01", "Received amount must be greater than 0")`), `receiptNumber` (`String`, `@Size(max=100, "Receipt number must not exceed 100 characters")`), `note` (`String`, `@Size(max=500, "Note must not exceed 500 characters")`).
- **`SepayWebhookRequest`** *(3 webhook KHÔNG có `@Valid`)*: `id` (`Long`), `gateway` (`String`), `transactionDate` (`String`), `accountNumber` (`String`), `code` (`String`), `content` (`String`), `transferType` (`String`), `transferAmount` (`Long`), `accumulated` (`Long`), `subAccount` (`String`), `referenceCode` (`String`), `description` (`String`).
- **`CreateDoctorScheduleRequest` & `UpdateDoctorScheduleRequest`**: `doctorId` (`Long`, `@NotNull("Bác sĩ không được để trống")`), `roomId` (`Long`, `@NotNull("Phòng không được để trống")`), `scheduleDate` (`LocalDate`, `@NotNull("Ngày làm việc không được để trống")`, `@FutureOrPresent("Ngày làm việc không được ở trong quá khứ")`), `shift` (`ShiftType`, `@NotNull("Ca làm việc không được để trống")`), `maxCapacity` (`Integer`, `@NotNull("Sức chứa tối đa không được để trống")`, `@Positive("Sức chứa tối đa phải lớn hơn 0")`, `@Max(99999, "Sức chứa tối đa không được vượt quá 99999")`), `note` (`String`, `@Size(max=500, "Ghi chú không được vượt quá 500 ký tự")`).
- **`CreateAppointmentRequest`**: `patientId` (`Long`, `@NotNull("Patient id must not be null")`), `doctorScheduleId` (`Long`, `@NotNull("Doctor schedule id must not be null")`), `initialSymptoms` (`String`, `@NotBlank("Initial symptoms must not be blank")`, `@Size(max=4000, "Initial symptoms must not exceed 4000 characters")`), `visitReason` (`String`, `@NotBlank("Visit reason must not be blank")`, `@Size(max=500, "Visit reason must not exceed 500 characters")`), `feeId` (`Long`, optional).
- **`CreateWalkInAppointmentRequest`**: `patientId` (`Long`, `@NotNull("Patient id must not be null")`), `doctorScheduleId` (`Long`, `@NotNull("Doctor schedule id must not be null")`), `receivedAmount` (`BigDecimal`, `@NotNull("Received amount must not be null")`, `@DecimalMin("0.00", inclusive=false, "Received amount must be greater than zero")`), `initialSymptoms` (`String`, `@NotBlank("Initial symptoms must not be blank")`, `@Size(max=4000, "Initial symptoms must not exceed 4000 characters")`), `visitReason` (`String`, `@NotBlank("Visit reason must not be blank")`, `@Size(max=500, "Visit reason must not exceed 500 characters")`), `receiptNumber` (`String`, `@Size(max=100, "Receipt number must not exceed 100 characters")`), `note` (`String`, `@Size(max=1000, "Note must not exceed 1000 characters")`), `feeId` (`Long`, optional).
- **`ConfirmManualPaymentRequest`**: `receiptNumber` (`String`, `@NotBlank("Receipt number is required")`, `@Size(max=100, "Receipt number must not exceed 100 characters")`), `note` (`String`, `@Size(max=500, "Note must not exceed 500 characters")`).
- **`CreateMedicalRecordRequest`**: `initialDiagnosis` (`String`, `@NotBlank("Initial diagnosis must not be blank")`, `@Size(max=1000, "Initial diagnosis must not exceed 1000 characters")`), `clinicalNotes` (`String`, optional), `treatmentPlan` (`String`, optional).
- **`UpdateMedicalRecordRequest`**: `version` (`Long`, `@NotNull("Version must not be null")`), `initialDiagnosis` (`String`, `@Size(max=1000, "Initial diagnosis must not exceed 1000 characters")`), `clinicalConclusion` (`String`), `conclusionType` (`MedicalRecordConclusionType`), `clinicalNotes` (`String`), `treatmentPlan` (`String`).
- **`CreateLabTestRequestRequest`**: `medRecordId` (`Long`, `@NotNull("Medical Record ID is required")`), `note` (`String`), `labTestIds` (`List<Long>`, `@NotEmpty("At least one Lab Test must be selected")`).
- **`UpdateLabTestRequestStatusRequest`**: `status` (`LabTestRequestStatus`, `@NotNull("Status is required")`).
- **`CreateLabTestResultRequest` & `UpdateLabTestResultRequest`**: `resultData` (`String`, `@NotBlank("Result data is required")`).
- **`CreateMedicalServiceRequestRequest`**: `medRecordId` (`Long`, `@NotNull("Medical Record ID is required")`), `note` (`String`), `medServiceIds` (`List<Long>`, `@NotEmpty("At least one medical service must be selected")`).
- **`UpdateMedicalServiceRequestStatusRequest`**: `status` (`MedicalServiceRequestStatus`, `@NotNull("Status is required")`).
- **`UpdateMedicalServiceResultRequest`**: `resultData` (`String`, `@NotBlank("Result data cannot be blank")`).
- **`AdmissionRequestRequest`**: `patientId` (`Long`, `@NotNull("PatientId không được để trống")`), `medRecordId` (`Long`, `@NotNull("MedRecordId không được để trống")`), `bedId` (`Long`, `@NotNull("BedId không được để trống")`), `admissionDate` (`LocalDate`, `@NotNull("Ngày nhập viện không được để trống")`), `dischargeDate` (`LocalDate`, optional).
- **`AdmissionStatusUpdateRequest`**: `status` (`AdmissionStatus`, `@NotNull("Status không được để trống")`), `dischargeDate` (`LocalDate`, optional — bắt buộc khi `status=DISCHARGED`).
- **`AdmissionRecordRequest`**: `bloodPressure` (`String`, `@NotBlank("Huyết áp không được để trống")`), `heartRate` (`Integer`, `@NotNull("Nhịp tim không được để trống")`), `temperature` (`Double`, `@NotNull("Nhiệt độ không được để trống")`).

---

## 5. Tham chiếu Schema Response DTO (nguồn `dto/response/*.java` & `mapper/*.java`)

- **`RoleResponse`**: `roleId`, `roleName`, `description`.
- **`PermissionResponse`**: `permissionId`, `permissionName`, `detail`.
- **`RolePermissionResponse`**: `roleId`, `roleName`, `permissionId`, `permissionName`.
- **`AccountPermissionResponse`**: `accountId`, `email`, `permissionId`, `permissionName`.
- **`BranchResponse`**: `branchId`, `branchName`, `branchAddress`, `branchHotline`.
- **`RoomTypeResponse`**: `roomTypeId`, `roomTypeName`.
- **`RoomResponse`**: `roomId`, `roomCode`, `position`, `note`, `floor`, `roomTypeId`, `roomTypeName`, `branchId`, `branchName`, `specialtyId`, `specialtyName`.
- **`BedResponse`**: `bedId`, `price`, `status`, `roomId`.
- **`SpecialtyResponse`**: `specialtyId`, `specialtyCode`, `specialtyName`, `active` (`boolean`), `createdAt`, `updatedAt`.
- **`LabTestResponse`**: `labTestId`, `labTestName`, `price`, `active` (`boolean`).
- **`MedicalServiceResponse`**: `medServiceId`, `medicalServiceName`, `price`, `active` (`boolean`).
- **`ConsultationFeeResponse`**: `feeId`, `feeCode`, `feeName`, `specialty`, `specialtyId`, `specialtyCode`, `specialtyName`, `price`, `active` (`boolean`), `createdAt`, `updatedAt`.
- **`MedicineResponse`**: `medicineId`, `medicineName`, `activeIngredient`, `unit`, `description`, `active` (`boolean`), `sellingPrice`.
- **`MedicineLotResponse`**: `medicineLotId`, `medicineId`, `medicineName`, `lotNumber`, `manufacturingDate`, `expiryDate`, `quantity`, `importPrice`, `active` (`boolean`), `importDate`.
- **`PrescriptionResponse`**: `prescriptionId`, `medicalRecordId`, `note`, `active` (`boolean`), `createdAt`, `updatedAt`, `details` (`List<PrescriptionDetailResponse>`), `paymentStatus`, `totalPrice`.
  - **`PrescriptionDetailResponse`**: `prescriptionDetailId`, `medicineId`, `medicineName`, `dosage`, `frequency`, `duration`, `quantity`, `instruction`.
- **`RegisterResponse`**: `email`.
- **`AuthResponse`**: `accessToken`, `role`.
- **`AccountResponse`**: `accountId`, `email`, `roleId`, `roleName`, `isActive` (`Integer`), `fullName`, `actorId`.
- **`DoctorResponse`**: `doctorId`, `accountId`, `email`, `fullName`, `qualification`, `specialization`, `specialtyId`, `specialtyCode`, `specialtyName`, `licenseNum`, `identityNum`, `gender`, `phone`, `address`, `dateOfBirth`, `hireDate`, `experience`, `isActive` (`boolean` — kiểm chứng Jackson key `"active"` hay `"isActive"` tại #18, `QUIRK-NEW [QN-13]`).
- **`AdministratorResponse`**: `administratorId`, `accountId`, `email`, `fullName`, `identityNum`, `gender`, `phone`, `address`, `dateOfBirth`, `hireDate`, `isActive` (`Integer`).
- **`ReceptionistResponse`**: `receptionistId`, `accountId`, `fullName`, `identityNum`, `gender`, `phone`, `address`, `dateOfBirth`, `hireDate`, `shift`, `isActive` (`Integer`).
- **`TechnicianResponse`**: `technicianId`, `accountId`, `fullName`, `qualification`, `specialtyArea`, `licenseNum`, `identityNum`, `gender`, `phone`, `address`, `dateOfBirth`, `hireDate`, `experience`, `isActive` (`Integer`).
- **`PharmacistResponse`**: `pharmacistId`, `accountId`, `fullName`, `qualification`, `licenseNum`, `identityNum`, `gender`, `phone`, `address`, `dateOfBirth`, `hireDate`, `experience`, `isActive` (`Integer`).
- **`AccountantResponse`**: `accountantId`, `accountId`, `fullName`, `qualification`, `identityNum`, `gender`, `phone`, `address`, `dateOfBirth`, `hireDate`, `experience`, `isActive` (`Integer`).
- **`PatientResponse`**: `patientId`, `accountId`, `email`, `fullName`, `gender`, `dateOfBirth`, `phone`, `address`, `identityNum`, `medicalHistory`, `allergy`, `isActive` (`Integer`).
- **`PatientInsuranceResponse`**: `patientInsuranceId`, `patientId`, `fullName`, `insuranceNum`, `status`, `expiryDate`, `coveragePercent`.
- **`PaymentRecordResponse`**: `paymentRecordId`, `appointmentId`, `appointmentCode`, `medicalRecordId`, `prescriptionId`, `requestCode`, `totalPrice`, `receivedAmount`, `paymentStatus`, `createdAt`, `updatedAt`, `paidAt`, `transactions` (`List<PaymentTransactionResponse>`).
  - **`PaymentTransactionResponse`**: `transactionId`, `transferType`, `gateway`, `accountNumber`, `sepayTransactionId`, `transferAmount`, `transactionDate`, `referenceCode`, `content`, `description`, `receiptNumber`, `confirmedByAccountId`, `confirmedByEmail`, `processStatus`.
- **`DoctorScheduleResponse`**: `doctorScheduleId`, `doctorId`, `doctorName`, `specialtyId`, `specialtyName`, `roomId`, `roomCode`, `branchId`, `branchName`, `scheduleDate`, `shift`, `shiftStartTime`, `shiftEndTime`, `maxCapacity`, `currentBookingCount`, `lastQueueNumber`, `note`, `createdAt`, `updatedAt`.
- **`DoctorScheduleImportResponse`**: `createdCount` (`int`), `schedules` (`List<DoctorScheduleResponse>`).
- **`AppointmentResponse`**: `appointmentId`, `patientId`, `patientName`, `doctorScheduleId`, `doctorId`, `doctorName`, `feeId`, `feeName`, `feePrice`, `scheduleDate`, `shift`, `appointmentCode`, `queueNum`, `status`, `initialSymptoms`, `visitReason`, `createdAt`, `updatedAt`, `paidAt`, `paymentExpiresAt`, `expectedPaymentAmount`, `receivedPaymentAmount`, `paymentStatus`, `sepayTransactionId`, `paymentReferenceCode`, `paymentContent`, `checkedInAt`, `cancelledAt`, `roomCode`, `appointmentTime`.
- **`MedicalRecordResponse`**: `medicalRecordId`, `appointmentId`, `patientId`, `patientName`, `doctorId`, `doctorName`, `specialtyName`, `doctorScheduleId`, `appointmentDate`, `initialDiagnosis`, `clinicalConclusion`, `conclusionType`, `clinicalNotes`, `treatmentPlan`, `status`, `totalPrice`, `createdAt`, `updatedAt`, `completedAt`, `lockedAt`, `version`.
- **`LabTestRequestResponse`**: `labTestRequestId`, `medRecordId`, `requestCode`, `status`, `paymentStatus`, `totalPrice`, `note`, `createdAt`, `updatedAt`, `paidAt`, `patientName`, `items` (`List<LabTestRequestItemResponse>`).
  - **`LabTestRequestItemResponse`**: `labTestId`, `labTestName`, `snapshotPrice`.
- **`LabTestResultResponse`**: `labTestResultId`, `labTestRequestId`, `resultData`, `resultDate`.
- **`MedicalServiceRequestResponse`**: `medServiceRequestId`, `medRecordId`, `requestCode`, `status`, `paymentStatus`, `totalPrice`, `currency`, `note`, `createdAt`, `updatedAt`, `confirmedAt`, `cancelledAt`, `paidAt`, `patientName`, `items` (`List<MedicalServiceRequestItemResponse>`).
  - **`MedicalServiceRequestItemResponse`**: `medServiceId`, `medicalServiceName`, `snapshotPrice`.
- **`MedicalServiceResultResponse`**: `medServiceResultId`, `medServiceRequestId`, `resultData`, `createdAt`.
- **`AdmissionRequestResponse`**: `admissionId`, `patientId`, `patientFullName`, `medRecordId`, `bedId`, `bedRoomCode`, `bedRoomPosition`, `admissionDate`, `dischargeDate`, `status`, `totalPrice`.
- **`AdmissionRecordResponse`**: `admissionRecordId`, `admissionId`, `bloodPressure`, `heartRate`, `temperature`, `recordDate`.
- **`RevenueReportResponse`**: `fromDate`, `toDate`, `totalRevenue`, `totalExpense`, `netProfit`, `transactionCount`, `revenueByDate` (`List<RevenueBreakdownResponse>`), `revenueByGateway`, `revenueByOwnerType`.
  - **`RevenueBreakdownResponse`**: `key`, `totalAmount`, `transactionCount`.

---

## 6. Chi tiết hợp đồng từng Endpoint (`EP-001` .. `EP-194`)

### 6.1 Module `Rbac` (Người 2 — Issue #25 — Test #20)

#### `RoleController` (`controller/RoleController.java`, base `/api/roles`)
- **`EP-001`** `GET /api/roles` — `RoleController#getAll` (`RoleController.java:31-35`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: none | **Success**: `200` `application/json` `List<RoleResponse>`
  - **Errors**: `401`, `403` | **Tx/Lock**: `@Transactional(readOnly = true)` (`RoleServiceImpl.java:28`)
- **`EP-002`** `GET /api/roles/{id}` — `RoleController#getById` (`RoleController.java:37-41`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `RoleResponse`
  - **Errors**: `404` text `"Role not found: " + id` (`RoleServiceImpl.java:74`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-003`** `POST /api/roles` — `RoleController#create` (`RoleController.java:43-47`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid RoleRequest` | **Success**: `201` `application/json` `RoleResponse` (uppercase `roleName` tại `RoleMapper.java:14`)
  - **Errors**: `400` validation (JSON `{field: message}`) hoặc `400` text `"Invalid request body. Please check JSON syntax and date format yyyy-MM-dd"` (parse body); `409` text `"Role name already exists: " + request.getRoleName()` (`RoleServiceImpl.java:42`); `400` DB constraint nếu uppercase trùng khác case với check `existsByRoleName` | **Tx/Lock**: `@Transactional`
- **`EP-004`** `PUT /api/roles/{id}` — `RoleController#update` (`RoleController.java:49-53`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid RoleRequest` | **Success**: `200` `application/json` `RoleResponse` (uppercase `roleName`)
  - **Errors**: `404` text `"Role not found: " + id` (`:74`); `409` text `"Role name already exists: " + request.getRoleName()` (`:53`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-005`** `DELETE /api/roles/{id}` — `RoleController#delete` (`RoleController.java:55-61`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `404` text `"Role not found: " + id` (`:74`); `400` text `"Cannot delete role: it is assigned to one or more accounts"` (`RoleServiceImpl.java:66`); `400` DB FK nếu đang có `ROLE_PERMISSION` | **Tx/Lock**: `@Transactional`

#### `PermissionController` (`controller/PermissionController.java`, base `/api/permissions`)
- **`EP-006`** `GET /api/permissions` — `PermissionController#getAll` (`PermissionController.java:31-35`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: none | **Success**: `200` `application/json` `List<PermissionResponse>` | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-007`** `GET /api/permissions/{id}` — `PermissionController#getById` (`PermissionController.java:37-41`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `PermissionResponse`
  - **Errors**: `404` text `"Permission not found: " + id` (`PermissionServiceImpl.java:83`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-008`** `POST /api/permissions` — `PermissionController#create` (`PermissionController.java:43-47`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid PermissionRequest` | **Success**: `201` `application/json` `PermissionResponse`
  - **Errors**: `400` validation; `409` text `"Permission name already exists: " + request.getPermissionName()` (`PermissionServiceImpl.java:47`) | **Tx/Lock**: `@Transactional`
- **`EP-009`** `PUT /api/permissions/{id}` — `PermissionController#update` (`PermissionController.java:49-54`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid PermissionRequest` | **Success**: `200` `application/json` `PermissionResponse`
  - **Errors**: `404` text `"Permission not found: " + id` (`:83`); `409` text `"Permission name already exists: " + request.getPermissionName()` (`:58`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-010`** `DELETE /api/permissions/{id}` — `PermissionController#delete` (`PermissionController.java:56-62`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `404` text `"Permission not found: " + id`; `400` text `"Cannot delete permission: it is assigned to one or more roles"` (`PermissionServiceImpl.java:71`) hoặc `"Cannot delete permission: it is assigned to one or more accounts"` (`:75`) | **Tx/Lock**: `@Transactional`

#### `RolePermissionController` (`controller/RolePermissionController.java`, base `/api/role-permissions`)
- **`EP-011`** `POST /api/role-permissions` — `RolePermissionController#assign` (`RolePermissionController.java:30-34`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid RolePermissionRequest` | **Success**: `201` `application/json` `RolePermissionResponse`
  - **Errors**: `400` validation; `404` text `"Role not found: " + roleId` (`RolePermissionServiceImpl.java:37`) hoặc `"Permission not found: " + permissionId` (`:40`); `409` text `"Role already has this permission"` (`:47`) | **Tx/Lock**: `@Transactional`
- **`EP-012`** `DELETE /api/role-permissions` — `RolePermissionController#revoke` (`RolePermissionController.java:36-42`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid RolePermissionRequest` *(DELETE có request body)* | **Success**: `204` (empty body)
  - **Errors**: `400` validation (JSON) hoặc `400` text `"Invalid request body..."` (parse body); `404` text `"Role does not have this permission"` (`RolePermissionServiceImpl.java:65`) | **Tx/Lock**: `@Transactional`
- **`EP-013`** `GET /api/role-permissions/role/{roleId}` — `RolePermissionController#getByRoleId` (`RolePermissionController.java:44-48`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `roleId` (`Long`, required) | **Success**: `200` `application/json` `List<RolePermissionResponse>`
  - **Errors**: `404` text `"Role not found: " + roleId` (`RolePermissionServiceImpl.java:75`) | **Tx/Lock**: `@Transactional(readOnly = true)`

#### `AccountPermissionController` (`controller/AccountPermissionController.java`, base `/api/account-permissions`)
- **`EP-014`** `POST /api/account-permissions` — `AccountPermissionController#assign` (`AccountPermissionController.java:27-31`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid AccountPermissionRequest` | **Success**: `201` `application/json` `AccountPermissionResponse`
  - **Errors**: `400` validation; `404` text `"Account not found: " + accountId` (cũng 404 nếu `isActive != 1`, `AccountPermissionServiceImpl.java:40-42`) hoặc `"Permission not found: " + permissionId` (`:45`); `409` text `"This permission is already assigned to this account"` (`:50`) hoặc `"Account's role already has this permission"` (`:56`) | **Tx/Lock**: `@Transactional`
- **`EP-015`** `DELETE /api/account-permissions` — `AccountPermissionController#revoke` (`AccountPermissionController.java:33-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid AccountPermissionRequest` *(DELETE có request body)* | **Success**: `204` (empty body)
  - **Errors**: `400` validation (JSON) hoặc `400` text `"Invalid request body..."` (parse body); `404` text `"This permission is not assigned to this account"` (`AccountPermissionServiceImpl.java:71`) | **Tx/Lock**: `@Transactional`
- **`EP-016`** `GET /api/account-permissions/account/{accountId}` — `AccountPermissionController#getByAccountId` (`AccountPermissionController.java:40-44`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `accountId` (`Long`, required) | **Success**: `200` `application/json` `List<AccountPermissionResponse>`
  - **Errors**: `404` text `"Account not found: " + accountId` (cũng 404 nếu `isActive != 1`, `AccountPermissionServiceImpl.java:79-81`) | **Tx/Lock**: `@Transactional(readOnly = true)`

---

### 6.2 Module `Facility` (Người 2 — Issue #24 — Test #20)

#### `BranchController` (`controller/BranchController.java`, base `/api/branches`)
- **`EP-017`** `GET /api/branches` — `BranchController#getAll` (`BranchController.java:22-26`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR')")`
  - **Input**: none | **Success**: `200` `application/json` `List<BranchResponse>` | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-018`** `GET /api/branches/{id}` — `BranchController#getById` (`BranchController.java:28-32`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `BranchResponse`
  - **Errors**: `404` text `"Không tìm thấy chi nhánh với id: " + id` (`BranchServiceImpl.java:73`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-019`** `POST /api/branches` — `BranchController#create` (`BranchController.java:34-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid BranchRequest` | **Success**: `201` `application/json` `BranchResponse`
  - **Errors**: `400` validation; `409` text `"Tên chi nhánh đã tồn tại: " + request.getBranchName()` (`BranchServiceImpl.java:43`) | **Tx/Lock**: `@Transactional`
- **`EP-020`** `PUT /api/branches/{id}` — `BranchController#update` (`BranchController.java:40-45`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid BranchRequest` | **Success**: `200` `application/json` `BranchResponse`
  - **Errors**: `404` text `"Không tìm thấy chi nhánh với id: " + id`; `409` text `"Tên chi nhánh đã tồn tại: " + request.getBranchName()` (`BranchServiceImpl.java:57`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-021`** `DELETE /api/branches/{id}` — `BranchController#delete` (`BranchController.java:47-52`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `404` text `"Không tìm thấy chi nhánh với id: " + id`; `400` DB constraint nếu đang có `ROOM` tham chiếu | **Tx/Lock**: `@Transactional`

#### `RoomTypeController` (`controller/RoomTypeController.java`, base `/api/room-types`)
- **`EP-022`** `GET /api/room-types` — `RoomTypeController#getAllRoomTypes` (`RoomTypeController.java:22-26`)
  - **Auth**: Authenticated | `@PreAuthorize("isAuthenticated()")`
  - **Input**: none | **Success**: `200` `application/json` `List<RoomTypeResponse>` | **Tx/Lock**: Không `@Transactional`
- **`EP-023`** `GET /api/room-types/{id}` — `RoomTypeController#getRoomTypeById` (`RoomTypeController.java:28-32`)
  - **Auth**: Authenticated | `@PreAuthorize("isAuthenticated()")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `RoomTypeResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Room type not found with id: " + id` (`RoomTypeServiceImpl.java:35`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-024`** `POST /api/room-types` — `RoomTypeController#createRoomType` (`RoomTypeController.java:34-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid RoomTypeRequest` | **Success**: `201` `application/json` `RoomTypeResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Room type name already exists: " + request.getRoomTypeName()` (`RoomTypeServiceImpl.java:42`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-025`** `PUT /api/room-types/{id}` — `RoomTypeController#updateRoomType` (`RoomTypeController.java:40-45`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid RoomTypeRequest` | **Success**: `200` `application/json` `RoomTypeResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Room type not found with id: " + id` (`:55`) hoặc `"An unexpected error occurred: Room type name already exists: " + request.getRoomTypeName()` (`:58`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-026`** `DELETE /api/room-types/{id}` — `RoomTypeController#deleteRoomType` (`RoomTypeController.java:47-52`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Room type not found with id: " + id` (`:70`) hoặc `"An unexpected error occurred: Cannot delete room type: There are rooms currently using this room type."` (`:73`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: Không `@Transactional`

#### `RoomController` (`controller/RoomController.java`, base `/api/rooms`)
- **`EP-027`** `GET /api/rooms` — `RoomController#getAllRooms` (`RoomController.java:22-26`)
  - **Auth**: Authenticated | `@PreAuthorize("isAuthenticated()")`
  - **Input**: query `roomTypeId` (`Long`, optional, default `null`) | **Success**: `200` `application/json` `List<RoomResponse>` | **Tx/Lock**: Không `@Transactional`
- **`EP-028`** `GET /api/rooms/{id}` — `RoomController#getRoomById` (`RoomController.java:28-32`)
  - **Auth**: Authenticated | `@PreAuthorize("isAuthenticated()")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `RoomResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Room not found with id: " + id` (`RoomServiceImpl.java:70`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-029`** `POST /api/rooms` — `RoomController#createRoom` (`RoomController.java:34-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid RoomRequest` | **Success**: `201` `application/json` `RoomResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Room code already exists: " + request.getRoomCode()` (`:77`), `"An unexpected error occurred: Room type not found with id: " + request.getRoomTypeId()` (`:81`), `"An unexpected error occurred: Branch not found with id: " + request.getBranchId()` (`:84`, `QUIRK-NEW [QN-01]`); `400` text `"Chỉ loại phòng 'Phòng khám' mới được phép chọn chuyên khoa"` (`:97`) hoặc `"Không tìm thấy chuyên khoa với id: " + request.getSpecialtyId()` (`:100`, `QUIRK-NEW [QN-22]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-030`** `PUT /api/rooms/{id}` — `RoomController#updateRoom` (`RoomController.java:40-45`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid RoomRequest` | **Success**: `200` `application/json` `RoomResponse` (nếu `specialtyId == null` thì gán `specialty = null`)
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Room not found with id: " + id` (`:111`), `"An unexpected error occurred: Room code already exists: " + request.getRoomCode()` (`:114`), `"An unexpected error occurred: Room type not found with id: " + request.getRoomTypeId()` (`:118`), `"An unexpected error occurred: Branch not found with id: " + request.getBranchId()` (`:121`); `400` text `"Chỉ loại phòng 'Phòng khám' mới được phép chọn chuyên khoa"` (`:133`) hoặc `"Không tìm thấy chuyên khoa với id: " + request.getSpecialtyId()` (`:136`) | **Tx/Lock**: Không `@Transactional`
- **`EP-031`** `DELETE /api/rooms/{id}` — `RoomController#deleteRoom` (`RoomController.java:47-52`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Room not found with id: " + id` (`:149`) hoặc `"An unexpected error occurred: Cannot delete room: There are beds currently in this room."` (`:152`); `400` DB FK nếu đang có `DOCTOR_SCHEDULE` | **Tx/Lock**: Không `@Transactional`

#### `BedController` (`controller/BedController.java`, base `/api`)
- **`EP-032`** `GET /api/rooms/{roomId}/beds` — `BedController#getBedsByRoom` (`BedController.java:22-26`)
  - **Auth**: Authenticated | `@PreAuthorize("isAuthenticated()")`
  - **Input**: path `roomId` (`Long`, required) | **Success**: `200` `application/json` `List<BedResponse>`
  - **Errors**: `500` text `"An unexpected error occurred: Room not found with id: " + roomId` (`BedServiceImpl.java:37`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-033`** `POST /api/rooms/{roomId}/beds` — `BedController#addBed` (`BedController.java:28-33`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `roomId` (`Long`, required), body `@Valid BedRequest` *(bỏ qua `request.status`, luôn đặt `AVAILABLE`, `QUIRK-NEW [QN-21]`)* | **Success**: `201` `application/json` `BedResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Room not found with id: " + roomId` (`BedServiceImpl.java:48`) | **Tx/Lock**: Không `@Transactional`
- **`EP-034`** `PUT /api/beds/{id}` — `BedController#updateBed` (`BedController.java:35-40`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id` (`Long`, required), body `@Valid BedRequest` *(cập nhật `status` nếu `status != null && !trim().isEmpty()`)* | **Success**: `200` `application/json` `BedResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Bed not found with id: " + id` (`:62`); `500` text `"An unexpected error occurred: No enum constant com.healthcare.backend.entity.Bed.BedStatus.<UPPER>"` nếu `status` sai enum (`:66`, `QUIRK-NEW [QN-21]`) | **Tx/Lock**: Không `@Transactional`
- **`EP-035`** `DELETE /api/beds/{id}` — `BedController#deleteBed` (`BedController.java:42-47`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Bed not found with id: " + id` (`BedServiceImpl.java:76`); `400` DB FK nếu đang được `admission_request` tham chiếu | **Tx/Lock**: Không `@Transactional`

---

### 6.3 Module `Catalog` (Người 2 — Issue #26 — Test #20)

#### `SpecialtyController` (`controller/SpecialtyController.java`, base `/api/specialties`)
- **`EP-036`** `POST /api/specialties` — `SpecialtyController#create` (`SpecialtyController.java:29-33`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid SpecialtyRequest` | **Success**: `201` `application/json` `SpecialtyResponse`
  - **Errors**: `400` validation; `409` text `"Specialty code already exists"` (`SpecialtyServiceImpl.java:76`) hoặc `"Specialty name already exists"` (`:83`) | **Tx/Lock**: `@Transactional`
- **`EP-037`** `GET /api/specialties` — `SpecialtyController#getAll` (`SpecialtyController.java:35-39`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR')")`
  - **Input**: none | **Success**: `200` `application/json` `List<SpecialtyResponse>` (sắp xếp `specialtyName` ASC, gồm cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-038`** `GET /api/specialties/{id}` — `SpecialtyController#getById` (`SpecialtyController.java:41-45`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `SpecialtyResponse`
  - **Errors**: `404` text `"Specialty not found with id: " + id` (`SpecialtyServiceImpl.java:65`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-039`** `PUT /api/specialties/{id}` — `SpecialtyController#update` (`SpecialtyController.java:47-53`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid SpecialtyRequest` | **Success**: `200` `application/json` `SpecialtyResponse`
  - **Errors**: `404` text `"Specialty not found with id: " + id`; `409` text `"Specialty code already exists"` / `"Specialty name already exists"`; `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-040`** `PATCH /api/specialties/{id}/deactivate` — `SpecialtyController#deactivate` (`SpecialtyController.java:55-59`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `SpecialtyResponse` (`isActive = 0` → `active: false`)
  - **Errors**: `404` text `"Specialty not found with id: " + id` | **Tx/Lock**: `@Transactional`

#### `LabTestController` (`controller/LabTestController.java`, base `/api/lab-tests`)
- **`EP-041`** `GET /api/lab-tests` — `LabTestController#getAllLabTests` (`LabTestController.java:22-26`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN')")`
  - **Input**: none | **Success**: `200` `application/json` `List<LabTestResponse>` (chỉ `isActive = 1`, `labTestName` ASC) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-042`** `GET /api/lab-tests/{id}` — `LabTestController#getLabTestById` (`LabTestController.java:28-32`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `LabTestResponse`
  - **Errors**: `404` text `"Lab test not found with id: " + id` (cả khi `isActive != 1`, `LabTestServiceImpl.java:77`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-043`** `POST /api/lab-tests` — `LabTestController#createLabTest` (`LabTestController.java:34-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: body `@Valid LabTestRequest` | **Success**: `201` `application/json` `LabTestResponse` (cho phép `price = 0`)
  - **Errors**: `400` validation; `409` text `"Lab test name already exists"` (`LabTestServiceImpl.java:88`) | **Tx/Lock**: `@Transactional`
- **`EP-044`** `PUT /api/lab-tests/{id}` — `LabTestController#updateLabTest` (`LabTestController.java:40-46`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid LabTestRequest` | **Success**: `200` `application/json` `LabTestResponse`
  - **Errors**: `404` text `"Lab test not found with id: " + id`; `409` text `"Lab test name already exists"`; `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-045`** `PATCH /api/lab-tests/{id}/deactivate` — `LabTestController#deactivateLabTest` (`LabTestController.java:48-52`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `LabTestResponse` (`active: false`)
  - **Errors**: `404` text `"Lab test not found with id: " + id` (nếu đã deactivate trước đó cũng 404) | **Tx/Lock**: `@Transactional`

#### `MedicalServiceController` (`controller/MedicalServiceController.java`, base `/api/medical-services`)
- **`EP-046`** `GET /api/medical-services` — `MedicalServiceController#getAllMedicalServices` (`MedicalServiceController.java:22-26`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN')")`
  - **Input**: none | **Success**: `200` `application/json` `List<MedicalServiceResponse>` (chỉ `isActive = 1`, `medicalServiceName` ASC) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-047`** `GET /api/medical-services/{id}` — `MedicalServiceController#getMedicalServiceById` (`MedicalServiceController.java:28-32`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `MedicalServiceResponse`
  - **Errors**: `404` text `"Medical service not found with id: " + id` (cả khi `isActive != 1`, `MedicalServiceServiceImpl.java:77`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-048`** `POST /api/medical-services` — `MedicalServiceController#createMedicalService` (`MedicalServiceController.java:34-40`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: body `@Valid MedicalServiceRequest` | **Success**: `201` `application/json` `MedicalServiceResponse` (cho phép `price = 0`)
  - **Errors**: `400` validation; `409` text `"Medical service name already exists"` (`MedicalServiceServiceImpl.java:91`) | **Tx/Lock**: `@Transactional`
- **`EP-049`** `PUT /api/medical-services/{id}` — `MedicalServiceController#updateMedicalService` (`MedicalServiceController.java:42-48`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid MedicalServiceRequest` | **Success**: `200` `application/json` `MedicalServiceResponse`
  - **Errors**: `404` text `"Medical service not found with id: " + id`; `409` text `"Medical service name already exists"`; `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-050`** `PATCH /api/medical-services/{id}/deactivate` — `MedicalServiceController#deactivateMedicalService` (`MedicalServiceController.java:50-54`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `MedicalServiceResponse` (`active: false`)
  - **Errors**: `404` text `"Medical service not found with id: " + id` | **Tx/Lock**: `@Transactional`

#### `ConsultationFeeController` (`controller/ConsultationFeeController.java`, base `/api/consultation-fees`)
- **`EP-051`** `POST /api/consultation-fees` — `ConsultationFeeController#create` (`ConsultationFeeController.java:29-33`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_TECHNICIAN')")`
  - **Input**: body `@Valid ConsultationFeeRequest` | **Success**: `201` `application/json` `ConsultationFeeResponse` (cho phép nhiều fee cùng `specialtyId`)
  - **Errors**: `400` validation; `404` text `"Specialty not found with id: " + specialtyId` (cả khi specialty inactive, `ConsultationFeeServiceImpl.java:93-96`); `409` text `"Consultation fee code already exists"` (`:87`) | **Tx/Lock**: `@Transactional` (đồng bộ `specialtyRef` + text `specialty`)
- **`EP-052`** `GET /api/consultation-fees` — `ConsultationFeeController#getAll` (`ConsultationFeeController.java:35-39`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PATIENT')")`
  - **Input**: none | **Success**: `200` `application/json` `List<ConsultationFeeResponse>` (sắp xếp `specialty` ASC, `feeName` ASC, gồm cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-053`** `GET /api/consultation-fees/{id}` — `ConsultationFeeController#getById` (`ConsultationFeeController.java:41-45`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PATIENT')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `ConsultationFeeResponse`
  - **Errors**: `404` text `"Consultation fee not found with id: " + id` (`ConsultationFeeServiceImpl.java:77`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-054`** `PUT /api/consultation-fees/{id}` — `ConsultationFeeController#update` (`ConsultationFeeController.java:47-53`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid ConsultationFeeRequest` | **Success**: `200` `application/json` `ConsultationFeeResponse`
  - **Errors**: `404` text `"Consultation fee not found with id: " + id` hoặc `"Specialty not found with id: " + specialtyId`; `409` text `"Consultation fee code already exists"`; `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-055`** `PATCH /api/consultation-fees/{id}/deactivate` — `ConsultationFeeController#deactivate` (`ConsultationFeeController.java:55-59`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_TECHNICIAN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `ConsultationFeeResponse` (`active: false`)
  - **Errors**: `404` text `"Consultation fee not found with id: " + id` | **Tx/Lock**: `@Transactional`

---

### 6.4 Module `Pharmacy` (Người 2 — Issues #27, #28, #43 — Test #20)

#### `MedicineController` (`controller/MedicineController.java`, base `/api/medicines`, Issue #27)
- **`EP-056`** `GET /api/medicines` — `MedicineController#getAllMedicines` (`MedicineController.java:28-31`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: none | **Success**: `200` `application/json` `List<MedicineResponse>` (`isActive = 1`, `medicineName` ASC) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-057`** `GET /api/medicines/{id}` — `MedicineController#getMedicineById` (`MedicineController.java:33-36`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `MedicineResponse`
  - **Errors**: `404` text `"Medicine not found with id: " + id` (cả khi inactive, `MedicineServiceImpl.java:89`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-058`** `POST /api/medicines` — `MedicineController#createMedicine` (`MedicineController.java:38-42`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: body `@Valid MedicineRequest` (`sellingPrice` null → `BigDecimal.ZERO`) | **Success**: `201` `application/json` `MedicineResponse`
  - **Errors**: `400` validation; `409` text `"Medicine name already exists"` (`MedicineServiceImpl.java:100`) | **Tx/Lock**: `@Transactional`
- **`EP-059`** `PUT /api/medicines/{id}` — `MedicineController#updateMedicine` (`MedicineController.java:44-50`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` (`Long`, required), body `@Valid MedicineRequest` | **Success**: `200` `application/json` `MedicineResponse`
  - **Errors**: `404` text `"Medicine not found with id: " + id`; `409` text `"Medicine name already exists"`; `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-060`** `DELETE /api/medicines/{id}` — `MedicineController#deactivateMedicine` (`MedicineController.java:52-55`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `MedicineResponse` (`active: false`) *(trả 200 DTO, không phải 204)*
  - **Errors**: `404` text `"Medicine not found with id: " + id`; `400` text `"Không thể ngừng kinh doanh thuốc này vì số lượng tồn kho (" + totalStock + " đơn vị) lớn hơn mức cho phép (<= 10 đơn vị)"` khi `totalStock > 10` (`MedicineServiceImpl.java:77-79`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicineLotRepository#findAllByMedicineIdAndIsActiveForUpdate`

#### `MedicineLotController` (`controller/MedicineLotController.java`, base `/api/medicine-lots`, Issue #28)
- **`EP-061`** `GET /api/medicine-lots` — `MedicineLotController#getAllMedicineLots` (`MedicineLotController.java:29-34`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: query `medicineId` (`Long`, optional, default `null`) | **Success**: `200` `application/json` `List<MedicineLotResponse>` (`isActive = 1`, `expiryDate` ASC) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-062`** `GET /api/medicine-lots/{id}` — `MedicineLotController#getMedicineLotById` (`MedicineLotController.java:36-39`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `MedicineLotResponse`
  - **Errors**: `404` text `"Medicine lot not found with id: " + id` (cả khi inactive, `MedicineLotServiceImpl.java:89`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-063`** `POST /api/medicine-lots` — `MedicineLotController#createMedicineLot` (`MedicineLotController.java:41-47`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: body `@Valid MedicineLotRequest` | **Success**: `201` `application/json` `MedicineLotResponse` (`importDate` mặc định `LocalDate.now()` qua `@PrePersist`)
  - **Errors**: `400` validation; `404` text `"Medicine not found with id: " + medicineId` (`:94`); `400` text `"Quantity must be greater than or equal to 0"` (`:99`) hoặc `"Expiry date must be after manufacturing date"` (`:104`); `409` text `"Medicine lot number already exists for this medicine"` (`:120`) | **Tx/Lock**: `@Transactional`
- **`EP-064`** `PUT /api/medicine-lots/{id}` — `MedicineLotController#updateMedicineLot` (`MedicineLotController.java:49-55`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` (`Long`, required), body `@Valid MedicineLotRequest` | **Success**: `200` `application/json` `MedicineLotResponse`
  - **Errors**: `404` lot hoặc medicine; `400` validation/dates/quantity; `409` duplicate lotNumber | **Tx/Lock**: `@Transactional`
- **`EP-065`** `DELETE /api/medicine-lots/{id}` — `MedicineLotController#deactivateMedicineLot` (`MedicineLotController.java:57-60`)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `MedicineLotResponse` (`active: false`) *(trả 200 DTO, không phải 204)*
  - **Errors**: `404` text `"Medicine lot not found with id: " + id` | **Tx/Lock**: `@Transactional`

#### `PrescriptionController` (`controller/PrescriptionController.java`, base `/api/prescriptions`, Issue #43)
- **`EP-066`** `GET /api/prescriptions` — `PrescriptionController#getAllPrescriptions` (`PrescriptionController.java:29-33`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_PHARMACIST', 'ROLE_PATIENT')")`
  - **Input**: none | **Success**: `200` `application/json` `List<PrescriptionResponse>` (`isActive = 1`, `createdAt` DESC; nếu `isCurrentUserPatient()` lọc theo patient — lưu ý `QUIRK-01`: `ADMIN` mang `ROLE_PATIENT`!)
  - **Errors**: `404` text `"Patient profile not found for account: " + email` nếu `ROLE_PATIENT` (hoặc `ADMIN` theo `QUIRK-01`) không có row `PATIENT` (`PrescriptionServiceImpl.java:324`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-067`** `GET /api/prescriptions/{id}` — `PrescriptionController#getPrescriptionById` (`PrescriptionController.java:35-39`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_PHARMACIST', 'ROLE_PATIENT')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `PrescriptionResponse`
  - **Errors**: `404` text `"Prescription not found with id: " + id` (cả khi inactive/dispensed, `QUIRK-NEW [QN-08]`); `404` patient profile not found (`QUIRK-01`); `400` text `"Patient is not allowed to access this prescription"` (`PrescriptionServiceImpl.java:333`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-068`** `GET /api/prescriptions/medical-record/{medicalRecordId}` — `PrescriptionController#getPrescriptionByMedicalRecordId` (`PrescriptionController.java:41-47`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_PHARMACIST', 'ROLE_PATIENT')")`
  - **Input**: path `medicalRecordId` (`Long`, required) | **Success**: `200` `application/json` `PrescriptionResponse`
  - **Errors**: `404` text `"Prescription not found with medical record id: " + medicalRecordId` (`:81`); `400` text `"Patient is not allowed to access this prescription"` (`:333`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-069`** `POST /api/prescriptions` — `PrescriptionController#createPrescription` (`PrescriptionController.java:49-56`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: body `@Valid PrescriptionRequest` | **Success**: `201` `application/json` `PrescriptionResponse` (nếu có prescription `isActive = 0` trước đó của cùng `medicalRecordId` thì reactivate thay vì insert mới, `:97-108`)
  - **Errors**: `400` validation (`details[0].quantity`...); `404` text `"Medical record not found with id: " + medicalRecordId` (`:224`) hoặc `"Medicine not found with id: " + medicineId` (`:230`); `400` text `"Only completed medical records can have prescriptions"` (`:235`), `"Prescription already exists for this medical record"` (`:241`), `"Prescription details must not be empty"` (`:247`), `"Prescription detail quantity must be greater than or equal to 1"` (`:252`), `"Dược phẩm '" + name + "' không đủ tồn kho khả dụng. Tồn kho thực tế: " + totalStock + ", Yêu cầu kê đơn: " + qty` (`:273`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `MedicalRecord` và `MedicineLot`; tạo/cập nhật `PaymentRecord` mã `"PR-" + prescriptionId` (`QUIRK-NEW [QN-08]` nếu `PaymentRecord` đã `PAID` thì không đổi `totalPrice`)
- **`EP-070`** `PUT /api/prescriptions/{id}` — `PrescriptionController#updatePrescription` (`PrescriptionController.java:58-65`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: path `id` (`Long`, required), body `@Valid PrescriptionRequest` | **Success**: `200` `application/json` `PrescriptionResponse`
  - **Errors**: như `EP-069` + `404` `"Prescription not found with id: " + id`
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `MedicalRecord` và `MedicineLot`; gọi `createOrUpdatePrescriptionPayment` (`QUIRK-NEW [QN-08]`: nếu đã `PAID`, không cập nhật `totalPrice`)
- **`EP-071`** `POST /api/prescriptions/{id}/dispense` — `PrescriptionController#dispensePrescription` (`PrescriptionController.java:67-71`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_PHARMACIST')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `PrescriptionResponse` (`active: false`, `QUIRK-NEW [QN-08]`)
  - **Errors**: `404` `"Prescription not found with id: " + id`; `400` text `"Hóa đơn thanh toán cho đơn thuốc này không tồn tại."` (`:160`), `"Đơn thuốc chưa được thanh toán. Vui lòng thanh toán trước khi cấp phát."` (`:162`), `"Dược phẩm '" + name + "' không đủ tồn kho khả dụng để cấp phát. Yêu cầu: " + requiredQty + ", Có sẵn: " + totalStock` (`:187-189`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `MedicineLot`; trừ tồn kho FEFO (`expiryDate ASC`, bỏ lô `quantity <= 0` hoặc `expiryDate < today`); đặt `prescription.isActive = 0`
- **`EP-072`** `DELETE /api/prescriptions/{id}` — `PrescriptionController#deactivatePrescription` (`PrescriptionController.java:73-77`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_DOCTOR')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `PrescriptionResponse` (`active: false`) *(trả 200 DTO, không phải 204)*
  - **Errors**: `404` text `"Prescription not found with id: " + id` | **Tx/Lock**: `@Transactional`

### 6.5 Module `Auth` (Người 3 — Issue #29 — Test #20)

#### `AuthController` (`controller/AuthController.java`, base `/api/auth`)
- **`EP-073`** `POST /api/auth/register` — `AuthController#register` (`AuthController.java:32-35`)
  - **Auth**: Public (`SecurityConfig.java:76`)
  - **Input**: body `@Valid RegisterRequest` | **Success**: `200` *(không phải 201)* `application/json` `RegisterResponse` (`{ "email": "..." }`)
  - **Errors**: `400` validation; `409` text `"Email already exists: " + email` (`AuthServiceImpl.java:73`); `404` text `"Role PATIENT not found"` (`:76`)
  - **Tx/Side-effect**: `@Transactional`; tạo `Account` (`isActive = 0`, `role = PATIENT`, BCrypt `passwordHash`) + `Patient` (`fullName = "Chưa cập nhật"`); gửi mail xác thực (`EmailServiceImpl` nuốt lỗi SMTP, `QUIRK-NEW [QN-12]`)
- **`EP-074`** `POST /api/auth/register/verification-email` — `AuthController#verifyEmail` (`AuthController.java:37-41`)
  - **Auth**: Public
  - **Input**: query `token` (`String`, required) | **Success**: `200` `text/plain` `"Verify successfully."` (`AuthController.java:40`, `QUIRK-NEW [QN-05]`)
  - **Errors**: `400` text `"Invalid or expired token"` (`AuthServiceImpl.java:106`) hoặc `"Account is already active"` (`:113`); `404` text `"Account not found: " + email` (`:110`); `500` text `"An unexpected error occurred: ..."` nếu thiếu param `token` (`MissingServletRequestParameterException` rơi vào `handleGeneral`, xác nhận runtime ở #18) | **Tx/Lock**: `@Transactional` (bật `account.isActive = 1`)
- **`EP-075`** `GET /api/auth/register/verification-email` — `AuthController#verifyEmailGet` (`AuthController.java:43-67`)
  - **Auth**: Public
  - **Input**: query `token` (`String`, required) | **Success**: `200` `text/plain` hoặc `text/html` *(Spring `ResponseEntity<String>` mặc định `text/plain` trừ khi browser/accept; kiểm chứng Content-Type thực tại #18)* body HTML `"<!DOCTYPE html>...Xác thực thành công!...http://161.35.109.58/login..."` (`AuthController.java:46-66`)
  - **Errors**: giống `EP-074` | **Tx/Lock**: `@Transactional`
- **`EP-076`** `POST /api/auth/login` — `AuthController#login` (`AuthController.java:69-72`)
  - **Auth**: Public
  - **Input**: body `@Valid AuthRequest` | **Success**: `200` `application/json` `AuthResponse` (`{accessToken, role}`)
  - **Errors**: `400` validation; `400` text `"Email or password is incorrect"` (`AuthServiceImpl.java:123, 129`) hoặc `"Account is not active"` (`:126`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-077`** `POST /api/auth/google` — `AuthController#loginWithGoogle` (`AuthController.java:74-77`)
  - **Auth**: Public
  - **Input**: body `@Valid GoogleLoginRequest` | **Success**: `200` `application/json` `AuthResponse`
  - **Errors**: `400` validation; `400` text `"Không thể xác thực Google token: " + msg` (`:144`), `"Google token không hợp lệ hoặc đã hết hạn"` (`:148`), `"Tài khoản chưa được kích hoạt"` (`:189`); `404` text `"Role PATIENT not found"` (`:171`)
  - **Tx/Side-effect**: `@Transactional`; tìm theo `googleId` → fallback `email` (link `googleId`) → tạo mới `Account` (`isActive = 1`, `passwordHash = null`) + `Patient` (`fullName` từ Google `name` hoặc `"Chưa cập nhật"`)
- **`EP-078`** `POST /api/auth/forgot-password` — `AuthController#forgotPassword` (`AuthController.java:79-83`)
  - **Auth**: Public
  - **Input**: body `@Valid ForgotPasswordRequest` | **Success**: `200` `text/plain` `"Mail sent successfully. Please check your email."` (`AuthController.java:82`)
  - **Errors**: `400` validation; `404` text `"Email not found: " + email` (`AuthServiceImpl.java:204`) | **Tx/Side-effect**: `@Transactional`; gửi mail reset (`/reset-password?token=...`, nuốt lỗi SMTP)
- **`EP-079`** `POST /api/auth/reset-password` — `AuthController#resetPassword` (`AuthController.java:85-91`)
  - **Auth**: Public
  - **Input**: query `token` (`String`, required), body `@Valid ResetPasswordRequest` | **Success**: `200` `text/plain` `"Password reset successfully."` (`AuthController.java:90`)
  - **Errors**: `400` validation; `400` text `"Invalid or expired token"` (`:213`), `"New passwords do not match"` (`:220`), `"New password cannot be the same as the old password"` (`:223`); `404` text `"Account not found: " + email` (`:217`) | **Tx/Lock**: `@Transactional`
- **`EP-080`** `POST /api/auth/change-password` — `AuthController#changePassword` (`AuthController.java:93-101`)
  - **Auth**: Method-guarded | `@PreAuthorize("isAuthenticated()")` dưới `/api/auth/**` (`permitAll` ở filter chain → unauthenticated có thể trả `403` từ `AccessDeniedException` ở `GlobalExceptionHandler`; kiểm chứng runtime tại #18, `QUIRK-NEW [QN-15]`)
  - **Input**: principal `UserPrincipal`, body `@Valid ChangePasswordRequest` | **Success**: `204` (empty body)
  - **Errors**: `403`/`401` (nếu thiếu token); `400` validation; `404` text `"Account not found: " + email` (`:232`); `400` text `"Old password incorrect"` (`:235`), `"New passwords do not match"` (`:238`), `"New password cannot be the same as the old password"` (`:241`) | **Tx/Lock**: `@Transactional`

---

### 6.6 Module `Account` (Người 3 — Issue #30 — Test #20)

#### `AccountController` (`controller/AccountController.java`, base `/api/accounts`)
- **`EP-081`** `GET /api/accounts` — `AccountController#getAll` (`AccountController.java:34-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: `Pageable` (`page`, `size`, `sort`) | **Success**: `200` `application/json` `Page<AccountResponse>` (chỉ `isActive = 1`; `QUIRK-NEW [QN-11]`: `ADMIN` trả `fullName = "Chưa cập nhật"`, `actorId = null`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-082`** `GET /api/accounts/{id}` — `AccountController#getById` (`AccountController.java:40-44`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `200` `application/json` `AccountResponse`
  - **Errors**: `404` text `"Account not found: " + id` (cả khi `isActive != 1`, `AccountServiceImpl.java:189-191`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-083`** `POST /api/accounts` — `AccountController#create` (`AccountController.java:46-50`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid AccountRequest` | **Success**: `201` `application/json` `AccountResponse`
  - **Errors**: `400` validation; `409` text `"Email already exists: " + email` (`:68`); `404` text `"Role not found: " + roleId` (`:71`); `500` text `"An unexpected error occurred: Password is required for new accounts"` nếu `password` null/blank (`:74`, `QUIRK-NEW [QN-01]`)
  - **Tx/Side-effect**: `@Transactional`; tạo actor profile theo `roleName` (`DOCTOR`, `RECEPTIONIST`, `PHARMACIST`, `TECHNICIAN`, `ACCOUNTANT`, `ADMIN`; **không** tạo cho `PATIENT`, `QUIRK-NEW [QN-11]`)
- **`EP-084`** `PUT /api/accounts/{id}` — `AccountController#update` (`AccountController.java:52-56`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required), body `@Valid AccountRequest` *(chỉ cập nhật `email` nếu đổi và `roleId` nếu đổi; không đổi password hay bảng actor)* | **Success**: `200` `application/json` `AccountResponse`
  - **Errors**: `404` account hoặc `"Role not found: " + roleId` (`:155`); `409` text `"Email already exists: " + email` (`:149`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-085`** `DELETE /api/accounts/{id}` — `AccountController#delete` (`AccountController.java:58-63`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `404` text `"Account not found: " + id`
  - **Tx/Side-effect**: `@Transactional`; set `account.isActive = 0`, chỉ cascade set `isActive = 0` sang `Doctor` và `Patient` (`AccountServiceImpl.java:168-176`, `QUIRK-NEW [QN-11]`)
- **`EP-086`** `GET /api/accounts/me` — `AccountController#getMe` (`AccountController.java:65-69`)
  - **Auth**: Authenticated | `@PreAuthorize("isAuthenticated()")`
  - **Input**: principal `UserPrincipal` | **Success**: `200` `application/json` `AccountResponse`
  - **Errors**: `404` text `"Account not found: " + email` (`AccountServiceImpl.java:183`) | **Tx/Lock**: `@Transactional(readOnly = true)`

---

### 6.7 Module `Staff` (Người 3 — Issues #31–#36 — Test #20)

#### `DoctorController` (`controller/DoctorController.java`, base `/api/doctors`, Issue #31)
- **`EP-087`** `GET /api/doctors` — `DoctorController#getAll` (`DoctorController.java:33-37`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<DoctorResponse>` (trả cả inactive, `QUIRK-NEW [QN-23]`; check Jackson key `"active"`/`"isActive"` tại #18, `QUIRK-NEW [QN-13]`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-088`** `GET /api/doctors/{doctorId}` — `DoctorController#getById` (`DoctorController.java:39-43`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `doctorId` (`Long`, required) | **Success**: `200` `application/json` `DoctorResponse`
  - **Errors**: `404` text `"[SVC] Không tìm thấy bác sĩ với id: " + doctorId` (`DoctorServiceImpl.java:150`)
  - **Tx/Side-effect**: `@Transactional(readOnly = true)` nhưng `findOrThrow` có fallback `accountId` và gọi `doctorRepository.save(doctor)` bật `isActive = 1` nếu đang inactive (`QUIRK-NEW [QN-03]`)
- **`EP-089`** `GET /api/doctors/me` — `DoctorController#getMe` (`DoctorController.java:45-49`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: principal | **Success**: `200` `application/json` `DoctorResponse`
  - **Errors**: `404` text `"Bác sĩ không tồn tại cho tài khoản email: " + email` (`DoctorServiceImpl.java:51`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-090`** `PUT /api/doctors/me` — `DoctorController#updateMe` (`DoctorController.java:51-57`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: principal, body `@Valid DoctorRequest` (`specialtyId` optional) | **Success**: `200` `application/json` `DoctorResponse`
  - **Errors**: `404` doctor hoặc `"Không tìm thấy chuyên khoa với id: " + specialtyId` (`:164-166`); `409` text `"Số giấy phép hành nghề đã tồn tại: " + licenseNum` (`:69`) hoặc `"Số CCCD đã tồn tại: " + identityNum` (`:75`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-091`** `POST /api/doctors` — `DoctorController#create` (`DoctorController.java:59-63`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid DoctorRequest` (`accountId`, `specialtyId` dùng trong service nhưng DTO không có `@NotNull` → nếu `null` sẽ lỗi `findById(null)` 500) | **Success**: `201` `application/json` `DoctorResponse`
  - **Errors**: `400` validation; `404` text `"Không tìm thấy tài khoản với id: " + accountId` (`:87`), `"Tài khoản không hoạt động với id: " + accountId` (`:90`), `"Không tìm thấy chuyên khoa với id: " + specialtyId` (`:164-166`); `409` text `"Account đã được liên kết với bác sĩ khác"` (`:94`), `"Số giấy phép hành nghề đã tồn tại: " + licenseNum` (`:98`), `"Số CCCD đã tồn tại: " + identityNum` (`:102`) | **Tx/Lock**: `@Transactional`
- **`EP-092`** `PUT /api/doctors/{doctorId}` — `DoctorController#update` (`DoctorController.java:65-71`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `doctorId` (`Long`, required), body `@Valid DoctorRequest` | **Success**: `200` `application/json` `DoctorResponse`
  - **Errors**: `404` doctor (kèm fallback `accountId` + auto-reactivate `QUIRK-NEW [QN-03]`) hoặc specialty; `409` licenseNum / identityNum; `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-093`** `DELETE /api/doctors/{doctorId}` — `DoctorController#delete` (`DoctorController.java:73-78`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `doctorId` (`Long`, required) | **Success**: `204` (empty body)
  - **Errors**: `404` text `"[SVC] Không tìm thấy bác sĩ với id: " + doctorId` (`findOrThrow` có fallback `accountId`) | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)

#### `AdministratorController` (`controller/AdministratorController.java`, base `/api/administrators`, Issue #32)
- **`EP-094`** `GET /api/administrators` — `AdministratorController#getAll` (`AdministratorController.java:28-32`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<AdministratorResponse>` (cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-095`** `GET /api/administrators/{adminId}` — `AdministratorController#getById` (`AdministratorController.java:34-38`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `adminId` (`Long`, required) | **Success**: `200` `application/json` `AdministratorResponse`
  - **Errors**: `404` text `"Không tìm thấy quản trị viên với id: " + adminId` (`AdministratorServiceImpl.java:106`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-096`** `GET /api/administrators/me` — `AdministratorController#getMe` (`AdministratorController.java:40-44`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: principal | **Success**: `200` `application/json` `AdministratorResponse`
  - **Errors**: `404` text `"Tài khoản quản trị không tồn tại cho email: " + email` (`:44`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-097`** `PUT /api/administrators/me` — `AdministratorController#updateMe` (`AdministratorController.java:46-52`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: principal, body `@Valid AdministratorRequest` | **Success**: `200` `application/json` `AdministratorResponse`
  - **Errors**: `404` `"Tài khoản quản trị không tồn tại cho email: " + email` (`:51`); `409` `"Số CCCD đã tồn tại: " + identityNum` (`:56`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-098`** `POST /api/administrators` — `AdministratorController#create` (`AdministratorController.java:54-58`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid AdministratorRequest` *(DTO không có `@NotNull` trên `accountId`, `QUIRK-NEW [QN-17]`)* | **Success**: `201` `application/json` `AdministratorResponse`
  - **Errors**: `400` validation; `404` `"Không tìm thấy tài khoản với id: " + accountId` (`:67`); `409` `"Tài khoản này đã có hồ sơ quản trị viên"` (`:70`), `"Số CCCD đã tồn tại: " + identityNum` (`:74`); `500` nếu `accountId == null` | **Tx/Lock**: `@Transactional`
- **`EP-099`** `PUT /api/administrators/{adminId}` — `AdministratorController#update` (`AdministratorController.java:60-66`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `adminId`, body `@Valid AdministratorRequest` | **Success**: `200` `application/json` `AdministratorResponse`
  - **Errors**: `404` admin; `409` `"Số CCCD đã tồn tại: " + identityNum` (`:89`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-100`** `DELETE /api/administrators/{adminId}` — `AdministratorController#delete` (`AdministratorController.java:68-73`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `adminId` | **Success**: `204` (empty body) | **Errors**: `404` admin | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)

#### `ReceptionistController` (`controller/ReceptionistController.java`, base `/api/receptionists`, Issue #33)
- **`EP-101`** `GET /api/receptionists` — `ReceptionistController#getAllReceptionists` (`ReceptionistController.java:26-30`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<ReceptionistResponse>` (cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-102`** `GET /api/receptionists/{id}` — `ReceptionistController#getReceptionistById` (`ReceptionistController.java:32-36`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `ReceptionistResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Receptionist not found with id: " + id` (`ReceptionistServiceImpl.java:36`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-103`** `GET /api/receptionists/me` — `ReceptionistController#getMe` (`ReceptionistController.java:38-42`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_RECEPTIONIST')")`
  - **Input**: principal | **Success**: `200` `application/json` `ReceptionistResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Receptionist not found with email: " + email` (`:71`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-104`** `PUT /api/receptionists/me` — `ReceptionistController#updateMe` (`ReceptionistController.java:44-50`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_RECEPTIONIST')")`
  - **Input**: principal, body `@Valid ReceptionistRequest` | **Success**: `200` `application/json` `ReceptionistResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Receptionist not found with email: " + email` (`:78`) hoặc `"An unexpected error occurred: Số CCCD đã tồn tại: " + identityNum` (`:83`) | **Tx/Lock**: `@Transactional`
- **`EP-105`** `POST /api/receptionists` — `ReceptionistController#createReceptionist` (`ReceptionistController.java:52-57`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid ReceptionistRequest` | **Success**: `201` `application/json` `ReceptionistResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Account not found with id: " + accountId` (`:47`); `400` DB constraint nếu `accountId` null/trùng hoặc `identityNum` trùng (`QUIRK-NEW [QN-17]`) | **Tx/Lock**: `@Transactional`
- **`EP-106`** `PUT /api/receptionists/{id}` — `ReceptionistController#updateReceptionist` (`ReceptionistController.java:59-65`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id`, body `@Valid ReceptionistRequest` | **Success**: `200` `application/json` `ReceptionistResponse`
  - **Errors**: `400` validation / DB unique `identityNum`; `500` text `"An unexpected error occurred: Receptionist not found with id: " + id` (`:59`) | **Tx/Lock**: `@Transactional`
- **`EP-107`** `DELETE /api/receptionists/{id}` — `ReceptionistController#deleteReceptionist` (`ReceptionistController.java:67-72`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Receptionist not found with id: " + id` (`:94`) | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)

#### `TechnicianController` (`controller/TechnicianController.java`, base `/api/technicians`, Issue #34)
- **`EP-108`** `GET /api/technicians` — `TechnicianController#getAllTechnicians` (`TechnicianController.java:26-30`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<TechnicianResponse>` (cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-109`** `GET /api/technicians/{id}` — `TechnicianController#getTechnicianById` (`TechnicianController.java:32-36`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `TechnicianResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Technician not found with id: " + id` (`TechnicianServiceImpl.java:36`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-110`** `GET /api/technicians/me` — `TechnicianController#getMe` (`TechnicianController.java:38-42`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_TECHNICIAN')")` *(ADMIN bị 403 theo QUIRK-01)*
  - **Input**: principal | **Success**: `200` `application/json` `TechnicianResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Technician not found with email: " + email` (`:71`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-111`** `PUT /api/technicians/me` — `TechnicianController#updateMe` (`TechnicianController.java:44-50`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_TECHNICIAN')")` *(ADMIN bị 403 theo QUIRK-01)*
  - **Input**: principal, body `@Valid TechnicianRequest` | **Success**: `200` `application/json` `TechnicianResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Technician not found with email: " + email` (`:78`) hoặc `"An unexpected error occurred: Số CCCD đã tồn tại: " + identityNum` (`:83`) | **Tx/Lock**: `@Transactional`
- **`EP-112`** `POST /api/technicians` — `TechnicianController#createTechnician` (`TechnicianController.java:52-57`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid TechnicianRequest` | **Success**: `201` `application/json` `TechnicianResponse`
  - **Errors**: `400` validation / DB constraint; `500` text `"An unexpected error occurred: Account not found with id: " + accountId` (`:47`) | **Tx/Lock**: `@Transactional`
- **`EP-113`** `PUT /api/technicians/{id}` — `TechnicianController#updateTechnician` (`TechnicianController.java:59-65`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id`, body `@Valid TechnicianRequest` | **Success**: `200` `application/json` `TechnicianResponse`
  - **Errors**: `400` validation / DB constraint; `500` text `"An unexpected error occurred: Technician not found with id: " + id` (`:59`) | **Tx/Lock**: `@Transactional`
- **`EP-114`** `DELETE /api/technicians/{id}` — `TechnicianController#deleteTechnician` (`TechnicianController.java:67-72`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Technician not found with id: " + id` (`:94`) | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)

#### `PharmacistController` (`controller/PharmacistController.java`, base `/api/pharmacists`, Issue #35)
- **`EP-115`** `GET /api/pharmacists` — `PharmacistController#getAllPharmacists` (`PharmacistController.java:26-30`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<PharmacistResponse>` (cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-116`** `GET /api/pharmacists/{id}` — `PharmacistController#getPharmacistById` (`PharmacistController.java:32-36`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `PharmacistResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Pharmacist not found with id: " + id` (`PharmacistServiceImpl.java:36`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-117`** `GET /api/pharmacists/me` — `PharmacistController#getMe` (`PharmacistController.java:38-42`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_PHARMACIST')")` *(ADMIN bị 403 theo QUIRK-01)*
  - **Input**: principal | **Success**: `200` `application/json` `PharmacistResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Pharmacist not found with email: " + email` (`:71`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-118`** `PUT /api/pharmacists/me` — `PharmacistController#updateMe` (`PharmacistController.java:44-50`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_PHARMACIST')")` *(ADMIN bị 403 theo QUIRK-01)*
  - **Input**: principal, body `@Valid PharmacistRequest` | **Success**: `200` `application/json` `PharmacistResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Pharmacist not found with email: " + email` (`:78`), `"An unexpected error occurred: Số CCCD đã tồn tại: " + identityNum` (`:83`), `"An unexpected error occurred: Số chứng chỉ hành nghề đã tồn tại: " + licenseNum` (`:89`) | **Tx/Lock**: `@Transactional`
- **`EP-119`** `POST /api/pharmacists` — `PharmacistController#createPharmacist` (`PharmacistController.java:52-57`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: body `@Valid PharmacistRequest` | **Success**: `201` `application/json` `PharmacistResponse`
  - **Errors**: `400` validation / DB constraint; `500` text `"An unexpected error occurred: Account not found with id: " + accountId` (`:47`) | **Tx/Lock**: `@Transactional`
- **`EP-120`** `PUT /api/pharmacists/{id}` — `PharmacistController#updatePharmacist` (`PharmacistController.java:59-65`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id`, body `@Valid PharmacistRequest` | **Success**: `200` `application/json` `PharmacistResponse`
  - **Errors**: `400` validation / DB constraint; `500` text `"An unexpected error occurred: Pharmacist not found with id: " + id` (`:59`) | **Tx/Lock**: `@Transactional`
- **`EP-121`** `DELETE /api/pharmacists/{id}` — `PharmacistController#deletePharmacist` (`PharmacistController.java:67-72`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Pharmacist not found with id: " + id` (`:100`) | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)

#### `AccountantController` (`controller/AccountantController.java`, base `/api/accountants`, Issue #36 — không có POST)
- **`EP-122`** `GET /api/accountants` — `AccountantController#getAllAccountants` (`AccountantController.java:25-29`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<AccountantResponse>` (cả inactive) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-123`** `GET /api/accountants/{id}` — `AccountantController#getAccountantById` (`AccountantController.java:31-35`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `AccountantResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Accountant not found with id: " + id` (`AccountantServiceImpl.java:33`, `QUIRK-NEW [QN-01]`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-124`** `GET /api/accountants/me` — `AccountantController#getMe` (`AccountantController.java:37-41`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ACCOUNTANT')")`
  - **Input**: principal | **Success**: `200` `application/json` `AccountantResponse`
  - **Errors**: `500` text `"An unexpected error occurred: Accountant not found with email: " + email` (`:53`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-125`** `PUT /api/accountants/me` — `AccountantController#updateMe` (`AccountantController.java:43-49`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ACCOUNTANT')")`
  - **Input**: principal, body `@Valid AccountantRequest` | **Success**: `200` `application/json` `AccountantResponse`
  - **Errors**: `400` validation; `500` text `"An unexpected error occurred: Accountant not found with email: " + email` (`:60`) hoặc `"An unexpected error occurred: Số CCCD đã tồn tại: " + identityNum` (`:65`) | **Tx/Lock**: `@Transactional`
- **`EP-126`** `PUT /api/accountants/{id}` — `AccountantController#updateAccountant` (`AccountantController.java:51-57`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id`, body `@Valid AccountantRequest` | **Success**: `200` `application/json` `AccountantResponse`
  - **Errors**: `400` validation / DB constraint; `500` text `"An unexpected error occurred: Accountant not found with id: " + id` (`:41`) | **Tx/Lock**: `@Transactional`
- **`EP-127`** `DELETE /api/accountants/{id}` — `AccountantController#deleteAccountant` (`AccountantController.java:59-64`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `204` (empty body)
  - **Errors**: `500` text `"An unexpected error occurred: Accountant not found with id: " + id` (`:76`) | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)

---

### 6.8 Module `Patient` (Người 3 — Issues #37, #38 — Test #20)

#### `PatientController` (`controller/PatientController.java`, base `/api/patients`, Issue #37)
- **`EP-128`** `GET /api/patients` — `PatientController#getAll` (`PatientController.java:26-30`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: `Pageable` | **Success**: `200` `application/json` `Page<PatientResponse>` (chỉ `isActive = 1`, `PatientServiceImpl.java:30`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-129`** `GET /api/patients/{id}` — `PatientController#getById` (`PatientController.java:32-36`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PHARMACIST', 'ROLE_TECHNICIAN')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `PatientResponse`
  - **Errors**: `404` text `"Không tìm thấy bệnh nhân với id: " + id` (cả khi `isActive != 1`, `PatientServiceImpl.java:115-118`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-130`** `GET /api/patients/me` — `PatientController#getMe` (`PatientController.java:38-42`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_PATIENT')")`
  - **Input**: principal | **Success**: `200` `application/json` `PatientResponse` (không lọc `isActive = 1`, `QUIRK-NEW [QN-19]`)
  - **Errors**: `404` text `"Patient not found with email: " + email` (`PatientServiceImpl.java:94`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-131`** `PUT /api/patients/me` — `PatientController#updateMe` (`PatientController.java:44-50`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_PATIENT')")`
  - **Input**: principal, body `@Valid PatientRequest` | **Success**: `200` `application/json` `PatientResponse`
  - **Errors**: `404` `"Patient not found with email: " + email` (`:101`); `409` text `"Identity number already exists: " + identityNum` (`:106`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-132`** `POST /api/patients` — `PatientController#create` (`PatientController.java:52-56`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: body `@Valid PatientRequest` (`accountId` optional — hỗ trợ walk-in không account) | **Success**: `201` `application/json` `PatientResponse` (`isActive = 1`)
  - **Errors**: `400` validation; `404` `"Không tìm thấy tài khoản với id: " + accountId` (`:45`) hoặc `"Tài khoản không hoạt động với id: " + accountId` (`:48`); `409` `"Tài khoản đã được liên kết với bệnh nhân khác"` (`:52`) hoặc `"Số CCCD đã tồn tại: " + identityNum` (`:57`) | **Tx/Lock**: `@Transactional`
- **`EP-133`** `PUT /api/patients/{id}` — `PatientController#update` (`PatientController.java:58-63`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id`, body `@Valid PatientRequest` (`accountId` không đổi) | **Success**: `200` `application/json` `PatientResponse`
  - **Errors**: `404` patient; `409` `"Số CCCD đã tồn tại: " + identityNum` (`:74`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-134`** `DELETE /api/patients/{id}` — `PatientController#delete` (`PatientController.java:65-70`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id` | **Success**: `204` (empty body) | **Errors**: `404` patient | **Tx/Lock**: `@Transactional` (soft delete `isActive = 0`)
- **`EP-135`** `GET /api/patients/search` — `PatientController#search` (`PatientController.java:72-76`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: query `query` (`String`, required) | **Success**: `200` `application/json` `PatientResponse` (exact `trim(identityNum) = trim(:query) or trim(phone) = trim(:query)` và `isActive = 1`, `PatientRepository.java:29-34`)
  - **Errors**: `404` text `"Không tìm thấy bệnh nhân với: " + query` (`PatientServiceImpl.java:133`) | **Tx/Lock**: `@Transactional(readOnly = true)`

#### `PatientInsuranceController` (`controller/PatientInsuranceController.java`, base `/api/patient-insurances`, Issue #38)
- **`EP-136`** `GET /api/patient-insurances/patient/{patientId}` — `PatientInsuranceController#getByPatientId` (`PatientInsuranceController.java:22-26`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_ACCOUNTANT')")`
  - **Input**: path `patientId` | **Success**: `200` `application/json` `List<PatientInsuranceResponse>`
  - **Errors**: `404` text `"Không tìm thấy bệnh nhân với id: " + patientId` (`PatientInsuranceServiceImpl.java:32`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-137`** `POST /api/patient-insurances` — `PatientInsuranceController#create` (`PatientInsuranceController.java:28-32`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: body `@Valid PatientInsuranceRequest` (`status` null → `"ACTIVE"`) | **Success**: `201` `application/json` `PatientInsuranceResponse`
  - **Errors**: `400` validation; `404` `"Không tìm thấy bệnh nhân với id: " + patientId` (`:42`) hoặc `"Bệnh nhân không hoạt động với id: " + patientId` (`:45`); `409` `"Số bảo hiểm đã tồn tại: " + insuranceNum` (`:49`); `400` `"Patient already has an active insurance"` (`:56`) | **Tx/Lock**: `@Transactional`
- **`EP-138`** `PUT /api/patient-insurances/{id}` — `PatientInsuranceController#update` (`PatientInsuranceController.java:34-39`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id`, body `@Valid PatientInsuranceRequest` *(bắt buộc `patientId != null` ở DTO nhưng không đổi `patient`, `QUIRK-NEW [QN-19]`)* | **Success**: `200` `application/json` `PatientInsuranceResponse`
  - **Errors**: `404` `"Không tìm thấy bảo hiểm với id: " + id` (`:97`); `409` `"Số bảo hiểm đã tồn tại: " + insuranceNum` (`:73`); `400` `"Patient already has an active insurance"` (`:79`); `400` validation | **Tx/Lock**: `@Transactional`
- **`EP-139`** `DELETE /api/patient-insurances/{id}` — `PatientInsuranceController#delete` (`PatientInsuranceController.java:41-46`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_ADMIN')")`
  - **Input**: path `id` | **Success**: `204` (empty body)
  - **Errors**: `404` `"Không tìm thấy bảo hiểm với id: " + id` | **Tx/Lock**: `@Transactional`

---

### 6.9 Module `Payment` (Người 3 — Issue #44 — Test #20)

#### `PaymentRecordController` (`controller/PaymentRecordController.java`, base `/api/payment-records`)
- **`EP-140`** `GET /api/payment-records` — `PaymentRecordController#getAll` (`PaymentRecordController.java:30-37`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT')")`
  - **Input**: query `paymentStatus` (`PaymentStatus`, optional), `appointmentId` (`Long`, optional), `medicalRecordId` (`Long`, optional) | **Success**: `200` `application/json` `List<PaymentRecordResponse>` (`createdAt` DESC, kèm `transactions` sort `transactionDate` DESC; nếu `isCurrentUserPatient()` lọc theo owner 3 loại — `QUIRK-01` khiến `ADMIN` rơi vào nhánh này!)
  - **Errors**: `404` `"Patient profile not found for account: " + email` (`PaymentRecordServiceImpl.java:208`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-141`** `GET /api/payment-records/{id}` — `PaymentRecordController#getById` (`PaymentRecordController.java:39-43`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `PaymentRecordResponse`
  - **Errors**: `404` `"Payment record not found with id: " + id` (`:97`); `404` `"Patient profile not found for account: " + email` (`:208`, `QUIRK-01`); `400` `"Patient is not allowed to access this payment record"` (`:113`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-142`** `POST /api/payment-records/medical-records/{medicalRecordId}/cash` — `PaymentRecordController#recordMedicalRecordCashPayment` (`PaymentRecordController.java:45-51`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `medicalRecordId`, body `@Valid RecordMedicalRecordPaymentRequest` | **Success**: `200` `application/json` `PaymentRecordResponse`
  - **Errors**: `400` validation; `404` `"Medical record not found with id: " + medicalRecordId` (`:128`) hoặc `"Medical record payment record not found for id: " + medicalRecordId` (`:138`); `400` `"Only draft medical records can be paid and moved to IN_PROGRESS"` (`:131`), `"Medical record has no payable requests"` (`:191`), `"Received amount must match medical record total price"` (`:194`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `MedicalRecord` và `PaymentRecord`; gọi `MedicalRecordBillingService#syncBilling`; tạo `PaymentTransaction` (`CASH`, `cash`, `SUCCESS`); đổi `MedicalRecord.status = IN_PROGRESS`; đồng bộ `paymentStatus = PAID` + `paidAt` cho toàn bộ `LabTestRequest` và `MedicalServiceRequest` của hồ sơ (`:320-334`)
- **`EP-143`** `POST /api/payment-records/prescriptions/{prescriptionId}/cash` — `PaymentRecordController#recordPrescriptionCashPayment` (`PaymentRecordController.java:53-58`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_PHARMACIST')")`
  - **Input**: path `prescriptionId` | **Success**: `200` `application/json` `PaymentRecordResponse` *(idempotent: nếu đã `PAID` trả luôn response hiện tại, `:355-357`)*
  - **Errors**: `404` `"Prescription payment record not found for id: " + prescriptionId` (`:352`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `PaymentRecord`; tạo `PaymentTransaction` (`CASH`, `cash`, `SUCCESS`, `content/description = "Thanh toán tiền mặt đơn thuốc " + requestCode`, `rawData = "CASH PAYMENT"`)
- **`EP-144`** `POST /api/payment-records/medical-records/sepay/webhook` — `PaymentRecordController#handleMedicalRecordSepayWebhook` (`PaymentRecordController.java:60-87`)
  - **Auth**: Public (`SecurityConfig.java:71`)
  - **Input**: headers `X-Secret-Key` (optional), `Authorization` (optional, chỉ strip prefix `"Apikey "` phân biệt hoa thường rồi `trim()`), body `SepayWebhookRequest` (**không** `@Valid`)
  - **Success**: `200` `application/json` `{"success": true, "medicalRecordId": <Long>, "requestCode": "<String>"}` *(idempotent theo `sepayTransactionId` hoặc `paymentStatus == PAID`)*
  - **Errors**: `400` text `"SePay webhook secret is not configured"` (`:338`), `"Invalid SePay webhook secret"` (`:342`), `"SePay webhook payload must not be null"` (`:475`), `"Only incoming transfers can confirm payments"` (`:479`), `"Webhook account number does not match configured SePay account"` (`:485`), `"Webhook transfer amount must be greater than zero"` (`:489`), `"Medical Record code was not found in SePay webhook payload"` (`:257`), `"Only draft medical records can be paid and moved to IN_PROGRESS"` (`:278`), `"Transfer amount does not match expected medical record total price: " + totalPrice` (`:283`), `"Payment confirmation conflict detected"` (`:316`); `404` `"Medical record not found with id: " + id` (`:263`) hoặc `"Medical record payment record not found for id: " + id` (`:267`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` + `refresh` trên `MedicalRecord` và `PaymentRecord`; chuyển `MedicalRecord.status = IN_PROGRESS`; propagate `PAID` sang toàn bộ lab/service requests (`QUIRK-NEW [QN-20]`)
- **`EP-145`** `POST /api/payment-records/prescriptions/sepay/webhook` — `PaymentRecordController#handlePrescriptionSepayWebhook` (`PaymentRecordController.java:89-116`)
  - **Auth**: Public (`SecurityConfig.java:72`)
  - **Input**: headers `X-Secret-Key`, `Authorization`, body `SepayWebhookRequest` (**không** `@Valid`)
  - **Success**: `200` `application/json` `{"success": true, "prescriptionId": <Long>, "requestCode": "<String>"}` *(idempotent theo `sepayTransactionId` hoặc `paymentStatus == PAID`)*
  - **Errors**: `400` secret/payload/transfer validation như `EP-144` + `"Prescription code was not found in SePay webhook payload"` (`:427`), `"Transfer amount does not match expected prescription total price: " + totalPrice` (`:443`), `"Payment confirmation conflict detected"` (`:469`); `404` `"Prescription payment record not found for id: " + id` (`:434`)
  - **Tx/Lock**: `@Transactional`; `PESSIMISTIC_WRITE` trên `PaymentRecord` (`QUIRK-NEW [QN-20]`)

### 6.10 Module `Scheduling` (Người 1 — Issue #11 — Test #19)

#### `DoctorScheduleController` (`controller/DoctorScheduleController.java`, base `/api/doctor-schedules`, class-level `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PATIENT')")`)
- **`EP-146`** `POST /api/doctor-schedules` — `DoctorScheduleController#create` (`DoctorScheduleController.java:37-41`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: body `@Valid CreateDoctorScheduleRequest` | **Success**: `201` `application/json` `DoctorScheduleResponse`
  - **Errors**: `400` validation (`@FutureOrPresent`, `@Positive`, ...); `400` `"Ngày làm việc không được để trống"` (`:274`) / `"Ngày làm việc không được ở trong quá khứ"` (`:277`); `404` `"[SCHED] Không tìm thấy bác sĩ với id: " + doctorId` (`:244`) hoặc `"Không tìm thấy phòng với id: " + roomId` (`:269`); `409` `"Bác sĩ đã có lịch ở ca này trong ngày đã chọn"` (`:289, 319`) hoặc `"Phòng đã được phân công cho bác sĩ khác ở ca này trong ngày đã chọn"` (`:301, 323`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `findDoctorOrThrow` fallback `accountId` và tự kích hoạt `Doctor` + `Account` (`isActive = 1`, `QUIRK-NEW [QN-03]`); `saveAndFlush` bắt `DataIntegrityViolationException` cho 2 unique constraint `UQ_SCHEDULE_DOCTOR_SHIFT` / `UQ_SCHEDULE_ROOM_SHIFT`
- **`EP-147`** `POST /api/doctor-schedules/import` — `DoctorScheduleController#importSchedules` (`DoctorScheduleController.java:43-47`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: `multipart/form-data`, part `file` (`MultipartFile`, required; cột Excel: 0=`doctorName`, 1=`roomCode`, 2=`scheduleDate` (`dd/MM/yyyy` hoặc ISO/Excel date), 3=`shift`) | **Success**: `201` `application/json` `DoctorScheduleImportResponse` (chỉ đạt 201 khi file không có dòng dữ liệu hợp lệ nào tạo mới vì `maxCapacity = 0` vi phạm `CHECK`, `QUIRK-NEW [QN-04]`)
  - **Errors**: `400` `"File tải lên trống"` (`:87`), `"Không tìm thấy bác sĩ đang hoạt động với tên: " + name + " ở dòng " + row` (`:115`), `"Không tìm thấy phòng với mã: " + code + " ở dòng " + row` (`:121`), `"Ngày trực không hợp lệ ở dòng " + row` (`:125`), `"Ngày làm việc không được ở trong quá khứ"` (`:277`), `"Ca trực không hợp lệ (MORNING, AFTERNOON, EVENING, NIGHT): " + shift + " ở dòng " + row` (`:134`), `"Lỗi khi đọc file Excel: " + msg` (`:157`, `catch (Exception e)` bọc cả `DuplicateResourceException` khi trùng ca bác sĩ/phòng lẫn `DataIntegrityViolationException` từ `chk_schedule_capacity` khi `maxCapacity = 0` — **không** trả 409, `QUIRK-NEW [QN-04]`)
  - **Tx/Lock**: `@Transactional`
- **`EP-148`** `GET /api/doctor-schedules` — `DoctorScheduleController#getAll` (`DoctorScheduleController.java:49-57`)
  - **Auth**: Role-guarded (kế thừa class-level) | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PATIENT')")`
  - **Input**: query `date` (`LocalDate`, ISO, optional), `startDate` (`LocalDate`, optional), `endDate` (`LocalDate`, optional), `doctorId` (`Long`, optional), `roomId` (`Long`, optional) | **Success**: `200` `application/json` `List<DoctorScheduleResponse>` (sort cuối trên Java stream: `scheduleDate` ASC, `shift.ordinal()` ASC, `doctorId` ASC, `DoctorScheduleServiceImpl.java:75-78`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-149`** `GET /api/doctor-schedules/{id}` — `DoctorScheduleController#getById` (`DoctorScheduleController.java:59-62`)
  - **Auth**: Role-guarded (class-level) | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PATIENT')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `DoctorScheduleResponse`
  - **Errors**: `404` `"Không tìm thấy lịch làm việc bác sĩ với id: " + id` (`DoctorScheduleServiceImpl.java:235`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-150`** `PUT /api/doctor-schedules/{id}` — `DoctorScheduleController#update` (`DoctorScheduleController.java:64-70`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id`, body `@Valid UpdateDoctorScheduleRequest` | **Success**: `200` `application/json` `DoctorScheduleResponse`
  - **Errors**: `400` validation / past date / `"Sức chứa tối đa không được nhỏ hơn số lượng đã đặt hiện tại"` (`:215`); `404` schedule / doctor / room; `409` duplicate shift / `@Version` conflict (`OptimisticLock`)
  - **Tx/Lock**: `@Transactional`; `DoctorSchedule` có `@Version`; `findDoctorOrThrow` có fallback `accountId` + auto-reactivate (`QUIRK-NEW [QN-03]`)
- **`EP-151`** `DELETE /api/doctor-schedules/{id}` — `DoctorScheduleController#delete` (`DoctorScheduleController.java:72-77`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id` | **Success**: Không bao giờ trả 204 với lịch tồn tại (`QUIRK-NEW [QN-02]`)
  - **Errors**: `404` `"Không tìm thấy lịch làm việc bác sĩ với id: " + id` (`:235`); `400` `"Không hỗ trợ xóa lịch làm việc bác sĩ"` (`:229`) | **Tx/Lock**: `@Transactional`

---

### 6.11 Module `Appointment` (Người 1 — Issues #12, #13 — Test #19)

#### `AppointmentController` (`controller/AppointmentController.java`, base `/api/appointments`)
- **`EP-152`** `POST /api/appointments` — `AppointmentController#create` (`AppointmentController.java:35-38`, Issue #12)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: body `@Valid CreateAppointmentRequest` | **Success**: `201` `application/json` `AppointmentResponse` (`status = PENDING`, `paymentExpiresAt = now + 10m`, `appointmentCode = "APT-" + 8 hex`)
  - **Errors**: `400` validation; `404` `"Patient not found with id: " + patientId` (cả khi inactive, `:378-381`), `"Doctor schedule not found with id: " + scheduleId` (`:388`), `"Consultation fee not found with id: " + feeId` (`:363`), `"Consultation fee not found for doctor specialty id: " + specialtyId` (`:372`); `400` `"Doctor specialty is required to resolve consultation fee"` (`:367`), `"Doctor schedule has expired"` (`:416`), `"Patient already has an active appointment"` (`:409`), `"Consultation fee is inactive"` (`:468`), `"Doctor schedule is full"` (`:431`, xác nhận theo baseline & chủ dự án, `QUIRK-NEW [QN-05]`), `"Unable to generate unique appointment code"` (`:736`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `Patient`, `DoctorSchedule`; tăng `currentBookingCount`, `lastQueueNumber`; tạo `PaymentRecord` (`UNPAID`, `requestCode = appointmentCode`); `@Version` trên `Appointment` và `DoctorSchedule`
- **`EP-153`** `POST /api/appointments/walk-in` — `AppointmentController#createWalkInPaidAppointment` (`AppointmentController.java:40-45`, Issue #12)
  - **Auth**: Role-guarded | `@PreAuthorize("hasRole('RECEPTIONIST')")`
  - **Input**: principal, body `@Valid CreateWalkInAppointmentRequest` | **Success**: `201` `application/json` `AppointmentResponse` (`status = CHECKED_IN`, `paidAt = checkedInAt = now`, `paymentStatus = PAID`)
  - **Errors**: giống `EP-152` + `400` `"Authenticated receptionist account is required"` (`:395`), `"Received amount is required"` (`:603`), `"Received amount must match consultation fee amount"` (`:607`); `404` `"Account not found with id: " + accountId` (`:400`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `Patient`, `DoctorSchedule`; tạo `PaymentRecord` (`PAID`) + `PaymentTransaction` (`CASH`, `transferType = "cash"`, `SUCCESS`, `confirmedBy = currentAccount`, `QUIRK-NEW [QN-20]`)
- **`EP-154`** `GET /api/appointments/{id}` — `AppointmentController#getById` (`AppointmentController.java:47-50`, Issue #12)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` | **Success**: `200` `application/json` `AppointmentResponse`
  - **Errors**: `404` `"Appointment not found with id: " + id` (`:352`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-155`** `GET /api/appointments` — `AppointmentController#getAll` (`AppointmentController.java:52-59`, Issue #12)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: query `patientId` (`Long`, optional), `doctorId` (`Long`, optional), `doctorScheduleId` (`Long`, optional), `status` (`AppointmentStatus`, optional) | **Success**: `200` `application/json` `List<AppointmentResponse>` (`createdAt` DESC) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-156`** `POST /api/appointments/{id}/check-in` — `AppointmentController#checkIn` (`AppointmentController.java:61-64`, Issue #12)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` | **Success**: `200` `application/json` `AppointmentResponse` (`status = CHECKED_IN`, `checkedInAt = now`)
  - **Errors**: `404` appointment; `400` `"Only confirmed appointments can be checked in"` (`:190`); `409` `@Version` conflict | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `Appointment`
- **`EP-157`** `POST /api/appointments/{id}/start` — `AppointmentController#start` (`AppointmentController.java:66-69`, Issue #12)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` | **Success**: `200` `application/json` `AppointmentResponse` (`status = IN_PROGRESS`)
  - **Errors**: `404` appointment; `400` `"Only checked-in appointments can be started"` (`:207`); `409` `@Version` conflict | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `Appointment`
- **`EP-158`** `POST /api/appointments/{id}/cancel` — `AppointmentController#cancel` (`AppointmentController.java:71-74`, Issue #12)
  - **Auth**: Authenticated (no `@PreAuthorize`, `QUIRK-NEW [QN-16]`)
  - **Input**: path `id` | **Success**: `200` `application/json` `AppointmentResponse` (`status = CANCELLED`, `cancelledAt = now`, giảm `DoctorSchedule.currentBookingCount` nếu `> 0`, giữ nguyên `lastQueueNumber`)
  - **Errors**: `404` appointment / schedule; `400` `"Appointment is already cancelled"` (`:223`), `"Paid appointments cannot be cancelled"` (với `CONFIRMED|CHECKED_IN|IN_PROGRESS|COMPLETED`, `:230`), `"Only pending appointments can be cancelled"` (với `PAYMENT_EXPIRED`, `:234`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `Appointment` và `DoctorSchedule`
- **`EP-159`** `POST /api/appointments/{id}/confirm-payment-manual` — `AppointmentController#confirmManualPayment` (`AppointmentController.java:76-82`, Issue #13)
  - **Auth**: Role-guarded | `@PreAuthorize("hasRole('RECEPTIONIST')")`
  - **Input**: principal, path `id`, body `@Valid ConfirmManualPaymentRequest` | **Success**: `200` `application/json` `AppointmentResponse` (`status = CONFIRMED`, `paidAt = now`, `paymentStatus = PAID`, `paymentContent = "Manual payment confirmed at counter"`)
  - **Errors**: `400` validation; `404` appointment / schedule / paymentRecord / account; `400` `"Appointment is already confirmed"` (`:423`), `"Only pending appointments can be confirmed for payment"` (`:425`), `"Doctor schedule has expired"` (`:416`), `"Payment confirmation conflict detected"` (`:346`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `Appointment`, `DoctorSchedule`, `PaymentRecord` + `refresh`; tạo `PaymentTransaction` (`CASH`, `transferType = "in"`, `content = "manual"`, `rawData = "{}"`, `QUIRK-NEW [QN-20]`)
- **`EP-160`** `POST /api/appointments/sepay/webhook` — `AppointmentController#handleSepayWebhook` (`AppointmentController.java:84-200`, Issue #13)
  - **Auth**: Public (`SecurityConfig.java:70`)
  - **Input**: headers `X-Secret-Key`, `Authorization` (chỉ strip `"Apikey "` rồi `trim()`), body `SepayWebhookRequest` (**không** `@Valid`)
  - **Routing (`AppointmentController.java:109-199`)**: quét `content` → `description` → `code` tìm `MR-\d+` (gọi `PaymentRecordService`) → `PR-\d+` (gọi `PaymentRecordService`) → `APT-[A-Z0-9]+` / `DK\d+` (gọi `AppointmentService`).
  - **Success**: `200` `application/json` `{"success": true, "appointmentId": <Long>, "appointmentCode": "<String>"}` (hoặc payload của `MR-` / `PR-` nếu được route sang `PaymentRecordService`). Idempotent theo `sepayTransactionId`.
  - **Errors (nhánh Appointment)**: `400` `"SePay webhook secret is not configured"` (`:651`), `"Invalid SePay webhook secret"` (`:655`), `"SePay webhook payload must not be null"` (`:661`), `"Only incoming transfers can confirm appointments"` (`:665`), `"Webhook account number does not match configured SePay account"` (`:671`), `"Webhook transfer amount must be greater than zero"` (`:675`), `"Appointment code was not found in SePay webhook payload"` (`:725`), `"Appointment is already confirmed"` (`:423`), `"Only pending appointments can be confirmed for payment"` (`:425`), `"Appointment payment reservation has expired"` (`:462`), `"Transfer amount does not match expected appointment amount: " + expected` (`:597`), `"Doctor schedule has expired"` (`:416`), `"Payment confirmation conflict detected"` (`:570`); `404` `"Appointment not found with ID: " + id` (`:269`), `"Appointment not found with code: " + code` (`:273`), schedule / paymentRecord not found
  - **Tx/Lock**: `@Transactional`; `PESSIMISTIC_WRITE` trên `Appointment`, `DoctorSchedule`, `PaymentRecord` + `refresh`

---

### 6.12 Module `MedicalRecord` (Người 4 — Issue #39, #22, #23 — Test #19)

#### `MedicalRecordController` (`controller/MedicalRecordController.java`, base `/api/medical-records`)
- **`EP-161`** `POST /api/medical-records/from-appointment/{appointmentId}` — `MedicalRecordController#createFromAppointment` (`MedicalRecordController.java:33-40`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: path `appointmentId`, body `@Valid CreateMedicalRecordRequest` | **Success**: `201` `application/json` `MedicalRecordResponse` (`status = DRAFT`, `totalPrice = 0`, `version = 0`)
  - **Errors**: `400` validation; `404` `"Appointment not found with id: " + appointmentId` (`:187`), `"Account not found with email: " + email` (`:194`), `"Doctor profile not found for account: " + email` (cũng 404 nếu doctor inactive, `:197, 200`); `400` `"Medical record can only be created for appointments in progress"` (`:59`), `"Doctor is not allowed to access this appointment"` (nếu không phải `ADMIN` và khác doctor, `:262`); `409` `"Medical record already exists for appointment id: " + appointmentId` (`:63, 80`)
  - **Tx/Side-effect**: `@Transactional`; gọi `MedicalRecordBillingService#initializePaymentRecord` tạo `PaymentRecord` (`MR-<id>`, `UNPAID`, `totalPrice = 0`, `receivedAmount = 0`)
- **`EP-162`** `GET /api/medical-records/{id}` — `MedicalRecordController#getById` (`MedicalRecordController.java:42-46`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT', 'ROLE_PHARMACIST', 'ROLE_TECHNICIAN')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `MedicalRecordResponse` *(không gọi `validateMedicalRecordAccess`, `QUIRK-NEW [QN-06]`)*
  - **Errors**: `404` `"Medical record not found with id: " + id` (`:173`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-163`** `GET /api/medical-records` — `MedicalRecordController#getAll` (`MedicalRecordController.java:48-56`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT', 'ROLE_PHARMACIST', 'ROLE_TECHNICIAN')")`
  - **Input**: query `patientId` (`Long`, optional), `doctorId` (`Long`, optional), `status` (`MedicalRecordStatus`, optional), `date` (`LocalDate`, ISO, optional → `[date 00:00:00, date+1 00:00:00)`) | **Success**: `200` `application/json` `List<MedicalRecordResponse>` (`createdAt` DESC; nếu `isCurrentUserPatient()` ép `patientId = currentPatientId` — lưu ý `QUIRK-01`: `ADMIN` mang `ROLE_PATIENT`!)
  - **Errors**: `404` `"Patient profile not found for account: " + email` (`:256`, ảnh hưởng `ADMIN` nếu không có patient row theo `QUIRK-01`); `400` `"Patient is not allowed to access other patients' medical records"` (`:96`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-164`** `PUT /api/medical-records/{id}` — `MedicalRecordController#update` (`MedicalRecordController.java:58-64`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: path `id`, body `@Valid UpdateMedicalRecordRequest` (bắt buộc `version`) | **Success**: `200` `application/json` `MedicalRecordResponse`
  - **Errors**: `400` validation; `404` medicalRecord / doctor / patient; `400` `"Doctor is not allowed to access this medical record"` (`:268`), `"Patient is not allowed to access this medical record"` (`:224`), `"Medical record is not editable"` (khi `status == LOCKED`, `:276`); `409` `Data was changed by another transaction, please try again` khi `request.version != medicalRecord.versionNumber` (`:284`)
  - **Tx/Side-effect**: `@Transactional`; `COMPLETED` vẫn sửa được (`QUIRK-NEW [QN-07]`); sau khi save gọi `MedicalRecordWorkflowService#completeIfReady` (nếu không có request nào chưa có kết quả → auto set `MedicalRecord.status = COMPLETED`, `completedAt = now`, `Appointment.status = COMPLETED`!)
- **`EP-165`** `POST /api/medical-records/{id}/complete` — `MedicalRecordController#complete` (`MedicalRecordController.java:66-70`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `MedicalRecordResponse` (`status = COMPLETED`, `completedAt = now`, `Appointment.status = COMPLETED`)
  - **Errors**: `404` medicalRecord; `400` access error, `"Medical record is not editable"` (`:276`), `"Only in-progress or draft medical records can be completed"` (nếu đã `COMPLETED`, `MedicalRecordWorkflowServiceImpl.java:63`), `"All lab test and medical service requests must have results before completion"` (`:67`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicalRecord`
- **`EP-166`** `POST /api/medical-records/{id}/lock` — `MedicalRecordController#lock` (`MedicalRecordController.java:72-76`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `MedicalRecordResponse` (`status = LOCKED`, `lockedAt = now`)
  - **Errors**: `404` medicalRecord; `400` access error, `"Only completed medical records can be locked"` (`:152`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicalRecord`

---

### 6.13 Module `LabTestRequest` (Người 4 — Issue #40 — Test #19)

#### `LabTestRequestController` (`controller/LabTestRequestController.java`, base `/api/lab-test-requests`)
- **`EP-167`** `POST /api/lab-test-requests` — `LabTestRequestController#createRequest` (`LabTestRequestController.java:29-34`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasRole('DOCTOR')")`
  - **Input**: body `@Valid CreateLabTestRequestRequest` | **Success**: `200` *(không phải 201, `QUIRK-NEW [QN-18]`)* `application/json` `ApiResponse<LabTestRequestResponse>` (`status = NOT_COLLECTED`, `paymentStatus = UNPAID`, `requestCode = "LTR-" + 8 hex`)
  - **Errors**: `400` validation; `400` `"At least one Lab Test must be selected"` (`:53`), `"Requests can only be created while medical record is DRAFT"` (`MedicalRecordWorkflowServiceImpl.java:37`); `404` `"Medical Record not found with id: " + medRecordId` (`:57`), `"Lab Test not found with id: " + labTestId` (`:70`, không check `isActive`, `QUIRK-NEW [QN-18]`); `400` DB constraint nếu `labTestIds` chứa ID trùng (composite PK `(lab_test_request_id, lab_test_id)`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `MedicalRecord`; snapshot giá từng `LabTest`; gọi `MedicalRecordBillingService#syncBilling` cập nhật `MedicalRecord.totalPrice` và `PaymentRecord` (`MR-<id>`)
- **`EP-168`** `GET /api/lab-test-requests` — `LabTestRequestController#getRequests` (`LabTestRequestController.java:36-43`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN')")`
  - **Input**: query `medRecordId` (`Long`, optional), `status` (`LabTestRequestStatus`, optional), `Pageable` | **Success**: `200` `application/json` `ApiResponse<Page<LabTestRequestResponse>>` *(4 nhánh: có `medRecordId` trả cả `UNPAID`; không có `medRecordId` lọc `paymentStatus = PAID`, `QUIRK-NEW [QN-24]`)* | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-169`** `GET /api/lab-test-requests/{id}` — `LabTestRequestController#getRequestById` (`LabTestRequestController.java:45-49`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `ApiResponse<LabTestRequestResponse>`
  - **Errors**: `404` `"Lab Test Request not found with id: " + id` (`:93`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-170`** `PUT /api/lab-test-requests/{id}/status` — `LabTestRequestController#updateStatus` (`LabTestRequestController.java:51-57`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('TECHNICIAN', 'ADMIN')")`
  - **Input**: path `id`, body `@Valid UpdateLabTestRequestStatusRequest` | **Success**: `200` `application/json` `ApiResponse<LabTestRequestResponse>` (`status = SAMPLE_COLLECTED`)
  - **Errors**: `400` validation; `404` request / medRecord / paymentRecord; `400` `"Requests can only be updated after medical record payment is recorded"` (`Workflow:45`), `"Medical record must be fully paid before updating requests"` (`Workflow:55`), `"Cannot update status of a " + currentStatus + " request"` (`:137`), `"Lab test request status can only be updated to SAMPLE_COLLECTED manually"` (`:141`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `LabTestRequest`, `MedicalRecord`, `PaymentRecord` + `syncBilling`
- **`EP-171`** `GET /api/lab-test-requests/medical-record/{medRecordId}` — `LabTestRequestController#getRequestsByMedRecord` (`LabTestRequestController.java:59-64`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT')")`
  - **Input**: path `medRecordId` | **Success**: `200` `application/json` `ApiResponse<List<LabTestRequestResponse>>` | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-172`** `POST /api/lab-test-requests/{requestId}/results` — `LabTestRequestController#createResult` (`LabTestRequestController.java:66-72`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasRole('TECHNICIAN')")` *(ADMIN bị 403 theo QUIRK-01)*
  - **Input**: path `requestId`, body `@Valid CreateLabTestResultRequest` | **Success**: `200` *(không phải 201)* `application/json` `ApiResponse<LabTestResultResponse>` (`LabTestRequest.status = RESULT_AVAILABLE`)
  - **Errors**: `400` validation; `404` request / medRecord / paymentRecord; `400` workflow errors (`IN_PROGRESS` & `PAID`); `409` `"Result already exists for this request"` (`:163`, khác 400 ở MedicalService!); `400` `"Sample must be collected before adding lab test result"` (`:167`)
  - **Tx/Lock/Side-effect**: `@Transactional` + `PESSIMISTIC_WRITE`; gọi `completeIfReady` (nếu tất cả request của MR đều `RESULT_AVAILABLE` → auto complete MR & Appointment)
- **`EP-173`** `GET /api/lab-test-requests/{requestId}/results` — `LabTestRequestController#getResults` (`LabTestRequestController.java:74-78`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('DOCTOR', 'TECHNICIAN', 'PATIENT')")` *(ADMIN qua được nhờ QUIRK-01)*
  - **Input**: path `requestId` | **Success**: `200` `application/json` `ApiResponse<LabTestResultResponse>`
  - **Errors**: `404` `"Lab Test Result not found for request id: " + requestId` (`:197`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-174`** `POST /api/lab-test-requests/{requestId}/upload-pdf` — `LabTestRequestController#uploadPdf` (`LabTestRequestController.java:80-92`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `requestId`, `multipart/form-data` part `file` (`MultipartFile`, required) | **Success**: `200` `application/json` `ApiResponse<String>` (`{"success": true, "message": "Success", "data": "Upload PDF thành công"}`)
  - **Errors/Notes**: Không kiểm tra `requestId` tồn tại trong DB hay định dạng MIME/PDF; ghi đè `uploads/lab/lab_{requestId}.pdf` (`QUIRK-NEW [QN-10]`)
- **`EP-175`** `GET /api/lab-test-requests/{requestId}/download-pdf` — `LabTestRequestController#downloadPdf` (`LabTestRequestController.java:94-106`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT')")`
  - **Input**: path `requestId` | **Success**: `200` `application/pdf` binary + header `Content-Disposition: attachment; filename="lab_{requestId}.pdf"` *(không bọc `ApiResponse`)*
  - **Errors**: `404` empty body nếu file `uploads/lab/lab_{requestId}.pdf` không tồn tại trên đĩa (`LabTestRequestController.java:99`)

#### `LabTestResultController` (`controller/LabTestResultController.java`, base `/api/lab-test-results`)
- **`EP-176`** `PUT /api/lab-test-results/{id}` — `LabTestResultController#updateResult` (`LabTestResultController.java:20-26`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasRole('TECHNICIAN')")` *(ADMIN bị 403 theo QUIRK-01)*
  - **Input**: path `id` (`resultId`), body `@Valid UpdateLabTestResultRequest` | **Success**: `200` `application/json` `ApiResponse<LabTestResultResponse>`
  - **Errors**: `400` validation; `404` `"Lab Test Result not found with id: " + id` (`:186`) hoặc paymentRecord; `400` workflow (`MR` phải đang `IN_PROGRESS` & `PAID`, xem `QUIRK-NEW [QN-18]`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicalRecord`

---

### 6.14 Module `MedicalServiceRequest` (Người 4 — Issue #41 — Test #19)

#### `MedicalServiceRequestController` (`controller/MedicalServiceRequestController.java`, base `/api/medical-service-requests`)
- **`EP-177`** `POST /api/medical-service-requests` — `MedicalServiceRequestController#createRequest` (`MedicalServiceRequestController.java:28-33`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasRole('DOCTOR')")`
  - **Input**: body `@Valid CreateMedicalServiceRequestRequest` | **Success**: `200` *(không phải 201, `QUIRK-NEW [QN-18]`)* `application/json` `ApiResponse<MedicalServiceRequestResponse>` (`status = NOT_COLLECTED`, `paymentStatus = UNPAID`, `currency = "VND"`, `requestCode = UUID[0..10]`)
  - **Errors**: `400` validation; `404` `"Medical Record not found with id: " + medRecordId` (`:53`), `"Medical Service not found with id: " + serviceId` (`:74`); `400` `"Requests can only be created while medical record is DRAFT"` (`Workflow:37`), `"At least one medical service must be selected"` (`:57`), `"Medical service " + name + " is not active"` (`:77`)
  - **Tx/Lock/Side-effect**: `@Transactional`; `PESSIMISTIC_WRITE` trên `MedicalRecord`; snapshot giá; gọi `syncBilling`
- **`EP-178`** `GET /api/medical-service-requests` — `MedicalServiceRequestController#getRequests` (`MedicalServiceRequestController.java:35-42`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT')")`
  - **Input**: query `medRecordId` (`Long`, optional), `status` (`MedicalServiceRequestStatus`, optional), `Pageable` | **Success**: `200` `application/json` `ApiResponse<Page<MedicalServiceRequestResponse>>` *(có `medRecordId` trả cả `UNPAID`; thiếu `medRecordId` lọc `paymentStatus = PAID`, `QUIRK-NEW [QN-24]`)* | **Tx/Lock**: Không `@Transactional`
- **`EP-179`** `GET /api/medical-service-requests/{id}` — `MedicalServiceRequestController#getRequestById` (`MedicalServiceRequestController.java:44-48`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `ApiResponse<MedicalServiceRequestResponse>`
  - **Errors**: `404` `"Medical Service Request not found with id: " + id` (`:106`) | **Tx/Lock**: `@Transactional(readOnly = true)`
- **`EP-180`** `PUT /api/medical-service-requests/{id}/status` — `MedicalServiceRequestController#updateStatus` (`MedicalServiceRequestController.java:50-56`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `id`, body `@Valid UpdateMedicalServiceRequestStatusRequest` | **Success**: `200` `application/json` `ApiResponse<MedicalServiceRequestResponse>` (`status = SAMPLE_COLLECTED`)
  - **Errors**: `400` validation; `404` request / medRecord / paymentRecord; `400` workflow (`IN_PROGRESS` & `PAID`), `"Cannot update status from " + currentStatus` (`:141`), `"Medical service request status can only be updated to SAMPLE_COLLECTED manually"` (`:145`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicalRecord` & `PaymentRecord` + `syncBilling`
- **`EP-181`** `POST /api/medical-service-requests/{requestId}/results` — `MedicalServiceRequestController#createResult` (`MedicalServiceRequestController.java:58-64`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `requestId`, body `@Valid UpdateMedicalServiceResultRequest` | **Success**: `200` *(không phải 201)* `application/json` `ApiResponse<MedicalServiceResultResponse>` (`MedicalServiceRequest.status = RESULT_AVAILABLE`)
  - **Errors**: `400` validation; `404` request / medRecord / paymentRecord; `400` workflow (`IN_PROGRESS` & `PAID`), `"Result already exists for this request"` (`:167` — trả **400** thay vì 409 như LabTest!, `QUIRK-NEW [QN-18]`), `"Request must be marked SAMPLE_COLLECTED before adding result"` (`:171`) | **Tx/Lock/Side-effect**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicalServiceRequest`, `MedicalRecord`; gọi `completeIfReady`
- **`EP-182`** `GET /api/medical-service-requests/{requestId}/results` — `MedicalServiceRequestController#getResults` (`MedicalServiceRequestController.java:66-70`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'PATIENT')")` *(thiếu `TECHNICIAN`, `QUIRK-NEW [QN-18]`)*
  - **Input**: path `requestId` | **Success**: `200` `application/json` `ApiResponse<MedicalServiceResultResponse>`
  - **Errors**: `404` `"Medical Service Result not found for request id: " + requestId` (`:202`) | **Tx/Lock**: Không `@Transactional`
- **`EP-183`** `POST /api/medical-service-requests/{requestId}/upload-pdf` — `MedicalServiceRequestController#uploadPdf` (`MedicalServiceRequestController.java:72-84`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `requestId`, `multipart/form-data` part `file` (`MultipartFile`, required) | **Success**: `200` `application/json` `ApiResponse<String>` (`data: "Upload PDF thành công"`)
  - **Notes**: Ghi đè `uploads/service/service_{requestId}.pdf`, không kiểm `requestId` hay MIME (`QUIRK-NEW [QN-10]`)
- **`EP-184`** `GET /api/medical-service-requests/{requestId}/download-pdf` — `MedicalServiceRequestController#downloadPdf` (`MedicalServiceRequestController.java:86-98`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT')")`
  - **Input**: path `requestId` | **Success**: `200` `application/pdf` binary + `Content-Disposition: attachment; filename="service_{requestId}.pdf"` | **Errors**: `404` empty body nếu file không tồn tại (`:91`)

#### `MedicalServiceResultController` (`controller/MedicalServiceResultController.java`, base `/api/medical-service-results`)
- **`EP-185`** `PUT /api/medical-service-results/{id}` — `MedicalServiceResultController#updateResult` (`MedicalServiceResultController.java:20-26`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyRole('ADMIN', 'TECHNICIAN')")`
  - **Input**: path `id` (`resultId`), body `@Valid UpdateMedicalServiceResultRequest` | **Success**: `200` `application/json` `ApiResponse<MedicalServiceResultResponse>`
  - **Errors**: `400` validation; `404` `"Medical Service Result not found with id: " + id` (`:190`) hoặc paymentRecord; `400` workflow (`MR` phải `IN_PROGRESS` & `PAID`, `QUIRK-NEW [QN-18]`) | **Tx/Lock**: `@Transactional` + `PESSIMISTIC_WRITE` trên `MedicalRecord`

---

### 6.15 Module `Admission` (Người 4 — Issue #42 — Test #19)

#### `AdmissionController` (`controller/AdmissionController.java`, base `/api`)
- **`EP-186`** `GET /api/admission-requests` — `AdmissionController#getAll` (`AdmissionController.java:29-33`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_RECEPTIONIST')")`
  - **Input**: none | **Success**: `200` `application/json` `List<AdmissionRequestResponse>` | **Tx/Lock**: Không `@Transactional`
- **`EP-187`** `GET /api/admission-requests/{id}` — `AdmissionController#getById` (`AdmissionController.java:35-39`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id` | **Success**: `200` `application/json` `AdmissionRequestResponse`
  - **Errors**: `404` `"Admission request not found with id: " + id` (`AdmissionServiceImpl.java:244`) | **Tx/Lock**: Không `@Transactional`
- **`EP-188`** `GET /api/patients/{patientId}/admissions` — `AdmissionController#getByPatientId` (`AdmissionController.java:41-45`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_PATIENT')")` *(không check ownership cho PATIENT, `QUIRK-NEW [QN-14]`)*
  - **Input**: path `patientId` | **Success**: `200` `application/json` `List<AdmissionRequestResponse>`
  - **Errors**: `404` `"Patient not found with id: " + patientId` (`:66`) | **Tx/Lock**: Không `@Transactional`
- **`EP-189`** `POST /api/admission-requests` — `AdmissionController#create` (`AdmissionController.java:47-51`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAuthority('ROLE_DOCTOR')")`
  - **Input**: body `@Valid AdmissionRequestRequest` | **Success**: `201` `application/json` `AdmissionRequestResponse` (`status = PENDING`, `totalPrice = null`)
  - **Errors**: `400` validation; `404` `"Patient not found with id: " + patientId` (`:79`), `"Medical record not found with id: " + medRecordId` (`:83`), `"Bed not found with id: " + bedId` (`:95`); `400` `"Medical record must be COMPLETED before requesting admission"` (`:87` — không check `conclusionType`, `QUIRK-NEW [QN-14]`), `"Bed is not available, current status: " + bed.getStatus()` (`:100`), `"Discharge date must be after admission date"` (`:105`); `409` `"This medical record already has an admission request"` (`:91`) | **Tx/Lock**: `@Transactional`
- **`EP-190`** `PUT /api/admission-requests/{id}/status` — `AdmissionController#updateStatus` (`AdmissionController.java:53-58`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_RECEPTIONIST')")`
  - **Input**: path `id`, body `@Valid AdmissionStatusUpdateRequest` | **Success**: `200` `application/json` `AdmissionRequestResponse`
  - **State transitions**: `PENDING -> ADMITTED` (check bed `AVAILABLE` → đổi `OCCUPIED`), `PENDING -> CANCELLED` (nếu bed `OCCUPIED` đổi `AVAILABLE`), `ADMITTED -> DISCHARGED` (bắt buộc `dischargeDate > admissionDate`; `days = ChronoUnit.DAYS.between(admissionDate, dischargeDate)`; `totalPrice = bed.price * days`; đổi bed về `AVAILABLE`)
  - **Errors**: `400` validation; `404` `"Admission request not found with id: " + id` (`:122`); `400` `"Cannot transition status from " + current + " to " + next` (`:200`), `"Bed is no longer available, status: " + bedStatus` (`:208`), `"Discharge date is required upon discharge"` (`:216`), `"Discharge date must be after admission date"` (`:219`) | **Tx/Lock**: `@Transactional`
- **`EP-191`** `GET /api/admission-requests/{admissionId}/records` — `AdmissionController#getRecords` (`AdmissionController.java:64-68`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_NURSE')")` *(`QUIRK-02`: giữ literal `ROLE_NURSE`)*
  - **Input**: path `admissionId` | **Success**: `200` `application/json` `List<AdmissionRecordResponse>`
  - **Errors**: `404` `"Admission request not found with id: " + admissionId` (`:244`) | **Tx/Lock**: Không `@Transactional`
- **`EP-192`** `POST /api/admission-requests/{admissionId}/records` — `AdmissionController#createRecord` (`AdmissionController.java:70-75`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_NURSE')")` *(`QUIRK-02`)*
  - **Input**: path `admissionId`, body `@Valid AdmissionRecordRequest` | **Success**: `201` `application/json` `AdmissionRecordResponse` (`recordDate = now` qua `@PrePersist`)
  - **Errors**: `400` validation; `404` admission; `400` `"Vital signs can only be recorded when the patient is admitted. Current status: " + status` (`:160-161`) | **Tx/Lock**: `@Transactional`
- **`EP-193`** `PUT /api/admission-records/{id}` — `AdmissionController#updateRecord` (`AdmissionController.java:77-82`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_DOCTOR', 'ROLE_NURSE')")` *(`QUIRK-02`)*
  - **Input**: path `id` (`recordId`), body `@Valid AdmissionRecordRequest` | **Success**: `200` `application/json` `AdmissionRecordResponse`
  - **Errors**: `400` validation; `404` `"Admission record not found with id: " + recordId` (`:175`); `400` `"Cannot edit records of a closed admission"` (khi `admission.status == DISCHARGED`, `:180`) | **Tx/Lock**: `@Transactional`

---

### 6.16 Module `Report` (Người 4 — Issue #45 — Test #19)

#### `RevenueReportController` (`controller/RevenueReportController.java`, base `/api/reports`)
- **`EP-194`** `GET /api/reports/revenue` — `RevenueReportController#getRevenueReport` (`RevenueReportController.java:24-32`)
  - **Auth**: Role-guarded | `@PreAuthorize("hasAnyAuthority('ROLE_ADMIN', 'ROLE_ACCOUNTANT')")`
  - **Input**: query `fromDate` (`LocalDate` ISO, optional, default `resolvedToDate.withDayOfMonth(1)`), `toDate` (`LocalDate` ISO, optional, default `LocalDate.now()`), `gateway` (`String`, optional, `trim()`, blank → `null`, so sánh case-insensitive), `ownerType` (`RevenueOwnerType`: `APPOINTMENT|MEDICAL_RECORD|PRESCRIPTION`, optional)
  - **Success**: `200` `application/json` `RevenueReportResponse`:
    - Chỉ lấy `PaymentTransaction` có `processStatus = SUCCESS` và `fromDate 00:00:00 <= transactionDate < (toDate + 1 day) 00:00:00` (order `transactionDate` ASC).
    - `revenueByDate` sort theo `transactionDate` ASC (`key = YYYY-MM-DD`); `revenueByGateway` (`key = uppercase(gateway)` hoặc `"UNKNOWN"`) và `revenueByOwnerType` (`key = APPOINTMENT|MEDICAL_RECORD|PRESCRIPTION`) giữ thứ tự gặp đầu tiên (`LinkedHashMap` trên list đã sort `transactionDate` ASC).
    - `totalExpense`: tổng `lot.quantity * lot.importPrice` của các `MedicineLot` có `importDate` trong `[fromDate, toDate]` inclusive — **không** lọc theo `gateway`/`ownerType` và dùng `quantity` hiện tại (`QUIRK-NEW [QN-09]`).
    - `netProfit = totalRevenue - totalExpense`.
  - **Errors**: `400` text `"fromDate must be before or equal to toDate"` (`RevenueReportServiceImpl.java:44`); `500` `text/plain` `"An unexpected error occurred: <message>"` nếu sai định dạng ngày `LocalDate` hoặc enum `ownerType` ở query (`MethodArgumentTypeMismatchException` rơi vào `GlobalExceptionHandler#handleGeneral`, khác với lỗi parse JSON body `400`; xác nhận runtime ở #18) | **Tx/Lock**: `@Transactional(readOnly = true)`
