# API Source Map (Java Baseline)

- **Java baseline repository**: `healthcare-management-system`
- **Java baseline commit**: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`
- **Root package**: `src/main/java/com/healthcare/backend/`
- **Migration baseline**: `src/main/resources/db/migration/V1__create_tables.sql` đến `V32__update_chk_payrecord_owner.sql` (không port `db/trigger`, `db/function`, `db/store-procedures`, `db/Transaction`, `db/demo`).
- **Quy mô đã kiểm kê từ source**: 16 module, 35 controller, 194 endpoint (cùng 2 service nội bộ không endpoint và 1 scheduler).

---

## 1. Hạ tầng bảo mật, ngoại lệ và dùng chung

| Thành phần | Nguồn Java | Vai trò & chi tiết đã xác minh |
|---|---|---|
| Entry point & Scheduler | `HealthcareBackendApplication.java` | `@SpringBootApplication`, `@EnableScheduling` |
| Security Filter Chain | `config/SecurityConfig.java:53-101` | Stateless JWT (`JwtFilter` trước `UsernamePasswordAuthenticationFilter`), CORS `*` (`GET, POST, PUT, DELETE, PATCH, OPTIONS`), `permitAll` cho `/api/auth/**`, 3 webhook SePay, `OPTIONS /**`, `/swagger-ui.html`, `/swagger-ui/**`, `/v3/api-docs/**`, `/revenue-report-mock.html`, `/error`; còn lại `.anyRequest().authenticated()`. Custom 401/403 `text/plain`. |
| JWT Filter | `security/JwtFilter.java:28-127` | Đọc `Authorization: Bearer ...`, `normalizeToken` (strip 1 lần `"Bearer "` và cặp ngoặc kép `"` ngoài), gọi `JwtServiceInterface`, tra `AccountRepository#findWithRoleByEmail` fallback `jwtService.extractRole`, tạo `UserPrincipal(accountId, email, roleName)`, mở rộng `ROLE_ADMIN` (QUIRK-01). |
| JWT Service | `security/JwtServiceInterface.java`, `security/JwtServiceImpl.java:19-117` | HS256 với key `SHA-256(jwt.secret)` 32 byte raw; access token claims: `sub`, `accountId`, `roleName`, `iat`, `exp`; verification token claims: `sub`, `iat`, `exp`. |
| Principal | `security/UserPrincipal.java:5-11` | `record UserPrincipal(Long accountId, String email, String role) implements Principal` (`getName() -> email`). |
| Exception Handler | `exception/GlobalExceptionHandler.java:20-76` | `@RestControllerAdvice` `@Order(HIGHEST_PRECEDENCE)`: `ResourceNotFoundException` (404), `DuplicateResourceException` (409), `DataIntegrityViolationException` (400), `BusinessException` (400), `AccessDeniedException` (403), `ObjectOptimisticLockingFailureException` (409), `MethodArgumentNotValidException` (400 JSON map), `HttpMessageNotReadableException` (400 text), `Exception` (500 text). |
| Custom Exceptions | `exception/ResourceNotFoundException.java`, `exception/DuplicateResourceException.java`, `exception/BusinessException.java` | Đều kế thừa `RuntimeException(String message)`. |
| Wrapper Response | `dto/response/ApiResponse.java:12-39` | `{success, message, data}`; `ApiResponse.success(data)` đặt `message = "Success"`. Dùng ở 4 controller: `LabTestRequestController`, `LabTestResultController`, `MedicalServiceRequestController`, `MedicalServiceResultController` (trừ `download-pdf`). |
| OpenAPI Config | `config/OpenApiConfig.java` | Cấu hình Swagger `bearerAuth` (không ảnh hưởng runtime API). |

---

## 2. Tổng hợp bản đồ theo Module / Controller

| Module | Người | Issue GĐ2 | Controller | Endpoints |
|---|---|---:|---|---:|
| `Rbac` | Người 2 | #25 | `RoleController`, `PermissionController`, `RolePermissionController`, `AccountPermissionController` | 16 |
| `Facility` | Người 2 | #24 | `BranchController`, `RoomTypeController`, `RoomController`, `BedController` | 19 |
| `Catalog` | Người 2 | #26 | `SpecialtyController`, `LabTestController`, `MedicalServiceController`, `ConsultationFeeController` | 20 |
| `Pharmacy` | Người 2 | #27, #28, #43 | `MedicineController`, `MedicineLotController`, `PrescriptionController` | 17 |
| `Auth` | Người 3 | #29 | `AuthController` | 8 |
| `Account` | Người 3 | #30 | `AccountController` | 6 |
| `Staff` | Người 3 | #31–#36 | `DoctorController`, `AdministratorController`, `ReceptionistController`, `TechnicianController`, `PharmacistController`, `AccountantController` | 41 |
| `Patient` | Người 3 | #37, #38 | `PatientController`, `PatientInsuranceController` | 12 |
| `Payment` | Người 3 | #44 | `PaymentRecordController` | 6 |
| `Scheduling` | Người 1 | #11 | `DoctorScheduleController` | 6 |
| `Appointment` | Người 1 | #12, #13, #46 | `AppointmentController` (+ `AppointmentPaymentReservationScheduler`) | 9 |
| `MedicalRecord` | Người 4 | #39, #22, #23 | `MedicalRecordController` (+ `MedicalRecordBillingService`, `MedicalRecordWorkflowService`) | 6 |
| `LabTestRequest` | Người 4 | #40 | `LabTestRequestController`, `LabTestResultController` | 10 |
| `MedicalServiceRequest` | Người 4 | #41 | `MedicalServiceRequestController`, `MedicalServiceResultController` | 9 |
| `Admission` | Người 4 | #42 | `AdmissionController` | 8 |
| `Report` | Người 4 | #45 | `RevenueReportController` | 1 |
| **Tổng** | | | **35 controller** | **194** |

---

## 3. Chi tiết bản đồ nguồn theo từng Module / Controller

### 3.1 Module `Rbac` (Người 2 — Issue #25)

#### `RoleController` (5 endpoints)
- **Controller**: `controller/RoleController.java`
- **Service**: `service/RoleService.java` → `service/impl/RoleServiceImpl.java`
- **Repository & queries**:
  - `repository/RoleRepository.java`: `findAll`, `findById`, `save`, `deleteById`, `existsByRoleName`, `existsByRoleNameAndRoleIdNot`
  - `repository/AccountRepository.java`: `existsByRole_RoleId`
- **DTOs**: `dto/request/RoleRequest.java` → `dto/response/RoleResponse.java`
- **Mapper**: `mapper/RoleMapper.java` (`toEntity`, `toResponse`, `updateEntityFromRequest`)
- **Entity**: `entity/Role.java` (`ROLE`)

#### `PermissionController` (5 endpoints)
- **Controller**: `controller/PermissionController.java`
- **Service**: `service/PermissionService.java` → `service/impl/PermissionServiceImpl.java`
- **Repository & queries**:
  - `repository/PermissionRepository.java`: `findAll`, `findById`, `save`, `deleteById`, `existsByPermissionName`, `existsByPermissionNameAndPermissionIdNot`
  - `repository/RolePermissionRepository.java`: `existsByPermission_PermissionId`
  - `repository/AccountPermissionRepository.java`: `existsByPermission_PermissionId`
- **DTOs**: `dto/request/PermissionRequest.java` → `dto/response/PermissionResponse.java`
- **Mapper**: `mapper/PermissionMapper.java`
- **Entity**: `entity/Permission.java` (`PERMISSION`)

#### `RolePermissionController` (3 endpoints)
- **Controller**: `controller/RolePermissionController.java`
- **Service**: `service/RolePermissionService.java` → `service/impl/RolePermissionServiceImpl.java`
- **Repository & queries**:
  - `repository/RolePermissionRepository.java`: `existsById(RolePermissionId)`, `save`, `deleteById(RolePermissionId)`, `findAllByRole_RoleId(Long)`
  - `repository/RoleRepository.java`: `findById`
  - `repository/PermissionRepository.java`: `findById`
- **DTOs**: `dto/request/RolePermissionRequest.java` → `dto/response/RolePermissionResponse.java`
- **Mapper**: `mapper/RolePermissionMapper.java`
- **Entity**: `entity/RolePermission.java` (`ROLE_PERMISSION`), `entity/RolePermissionId.java`, `entity/Role.java`, `entity/Permission.java`

#### `AccountPermissionController` (3 endpoints)
- **Controller**: `controller/AccountPermissionController.java`
- **Service**: `service/AccountPermissionService.java` → `service/impl/AccountPermissionServiceImpl.java`
- **Repository & queries**:
  - `repository/AccountPermissionRepository.java`: `existsById(AccountPermissionId)`, `save`, `deleteById(AccountPermissionId)`, `findAllByAccount_AccountId(Long)`
  - `repository/AccountRepository.java`: `findById`
  - `repository/PermissionRepository.java`: `findById`
  - `repository/RolePermissionRepository.java`: `existsById(RolePermissionId)`
- **DTOs**: `dto/request/AccountPermissionRequest.java` → `dto/response/AccountPermissionResponse.java`
- **Mapper**: `mapper/AccountPermissionMapper.java`
- **Entity**: `entity/AccountPermission.java` (`ACCOUNT_PERMISSION`), `entity/AccountPermissionId.java`, `entity/Account.java`, `entity/Permission.java`, `entity/RolePermissionId.java`

---

### 3.2 Module `Facility` (Người 2 — Issue #24)

#### `BranchController` (5 endpoints)
- **Controller**: `controller/BranchController.java`
- **Service**: `service/BranchService.java` → `service/impl/BranchServiceImpl.java`
- **Repository & queries**:
  - `repository/BranchRepository.java`: `findAll`, `findById`, `save`, `deleteById`, `existsByBranchName`, `existsByBranchNameAndBranchIdNot`
- **DTOs**: `dto/request/BranchRequest.java` → `dto/response/BranchResponse.java`
- **Mapper**: `mapper/BranchMapper.java`
- **Entity**: `entity/Branch.java` (`BRANCH`)

#### `RoomTypeController` (5 endpoints)
- **Controller**: `controller/RoomTypeController.java`
- **Service**: `service/RoomTypeService.java` → `service/impl/RoomTypeServiceImpl.java`
- **Repository & queries**:
  - `repository/RoomTypeRepository.java`: `findAll`, `findById`, `save`, `deleteById`, `existsByRoomTypeName`, `existsByRoomTypeNameAndRoomTypeIdNot`
  - `repository/RoomRepository.java`: `existsByRoomType_RoomTypeId`
- **DTOs**: `dto/request/RoomTypeRequest.java` → `dto/response/RoomTypeResponse.java`
- **Mapper**: Không có class Mapper riêng; map inline trong `RoomTypeServiceImpl.java` (`new RoomTypeResponse(...)`).
- **Entity**: `entity/RoomType.java` (`ROOM_TYPE`)

#### `RoomController` (5 endpoints)
- **Controller**: `controller/RoomController.java`
- **Service**: `service/RoomService.java` → `service/impl/RoomServiceImpl.java`
- **Repository & queries**:
  - `repository/RoomRepository.java`: `findByRoomType_RoomTypeId`, `findAll`, `findById`, `save`, `deleteById`, `existsByRoomCode`, `existsByRoomCodeAndRoomIdNot`
  - `repository/RoomTypeRepository.java`: `findById`
  - `repository/BranchRepository.java`: `findById`
  - `repository/SpecialtyRepository.java`: `findById`
  - `repository/BedRepository.java`: `existsByRoom_RoomId`
- **DTOs**: `dto/request/RoomRequest.java` → `dto/response/RoomResponse.java`
- **Mapper**: Không có class Mapper riêng; helper nội bộ `RoomServiceImpl#toDTO(Room)`.
- **Entity**: `entity/Room.java` (`ROOM`), `entity/RoomType.java`, `entity/Branch.java`, `entity/Specialty.java`

#### `BedController` (4 endpoints)
- **Controller**: `controller/BedController.java`
- **Service**: `service/BedService.java` → `service/impl/BedServiceImpl.java`
- **Repository & queries**:
  - `repository/BedRepository.java`: `findByRoom_RoomId`, `findById`, `save`, `deleteById`
  - `repository/RoomRepository.java`: `findById`
- **DTOs**: `dto/request/BedRequest.java` → `dto/response/BedResponse.java`
- **Mapper**: Không có class Mapper riêng; helper nội bộ `BedServiceImpl#toDTO(Bed)`.
- **Entity/Enum**: `entity/Bed.java` (`BED`), nested enum `Bed.BedStatus` (`AVAILABLE`, `OCCUPIED`, `MAINTENANCE`)

---

### 3.3 Module `Catalog` (Người 2 — Issue #26)

#### `SpecialtyController` (5 endpoints)
- **Controller**: `controller/SpecialtyController.java`
- **Service**: `service/SpecialtyService.java` → `service/impl/SpecialtyServiceImpl.java`
- **Repository & queries**:
  - `repository/SpecialtyRepository.java`: `findAllByOrderBySpecialtyNameAsc`, `findById`, `save`, `existsBySpecialtyCodeIgnoreCase`, `existsBySpecialtyCodeIgnoreCaseAndSpecialtyIdNot`, `existsBySpecialtyNameIgnoreCase`, `existsBySpecialtyNameIgnoreCaseAndSpecialtyIdNot`
- **DTOs**: `dto/request/SpecialtyRequest.java` → `dto/response/SpecialtyResponse.java`
- **Mapper**: `mapper/SpecialtyMapper.java`
- **Entity**: `entity/Specialty.java` (`SPECIALTY`, có `@PrePersist`, `@PreUpdate`)

#### `LabTestController` (5 endpoints)
- **Controller**: `controller/LabTestController.java`
- **Service**: `service/LabTestService.java` → `service/impl/LabTestServiceImpl.java`
- **Repository & queries**:
  - `repository/LabTestRepository.java`: `findAllByIsActiveOrderByLabTestNameAsc(1)`, `findByLabTestIdAndIsActive(id, 1)`, `save`, `existsByLabTestNameIgnoreCase`, `existsByLabTestNameIgnoreCaseAndLabTestIdNot`
- **DTOs**: `dto/request/LabTestRequest.java` → `dto/response/LabTestResponse.java` *(Lưu ý: `dto/request/LabTestDTO.java` tồn tại trong source nhưng không được dùng bởi controller/service nào)*
- **Mapper**: `mapper/LabTestMapper.java`
- **Entity**: `entity/LabTest.java` (`LAB_TEST`)

#### `MedicalServiceController` (5 endpoints)
- **Controller**: `controller/MedicalServiceController.java`
- **Service**: `service/MedicalServiceService.java` → `service/impl/MedicalServiceServiceImpl.java`
- **Repository & queries**:
  - `repository/MedicalServiceRepository.java`: `findAllByIsActiveOrderByMedicalServiceNameAsc(1)`, `findByMedServiceIdAndIsActive(id, 1)`, `save`, `existsByMedicalServiceNameIgnoreCase`, `existsByMedicalServiceNameIgnoreCaseAndMedServiceIdNot`
- **DTOs**: `dto/request/MedicalServiceRequest.java` → `dto/response/MedicalServiceResponse.java`
- **Mapper**: `mapper/MedicalServiceMapper.java`
- **Entity**: `entity/MedicalService.java` (`MEDICAL_SERVICE`)

#### `ConsultationFeeController` (5 endpoints)
- **Controller**: `controller/ConsultationFeeController.java`
- **Service**: `service/ConsultationFeeService.java` → `service/impl/ConsultationFeeServiceImpl.java`
- **Repository & queries**:
  - `repository/ConsultationFeeRepository.java`: `findAllByOrderBySpecialtyAscFeeNameAsc`, `findById`, `save`, `existsByFeeCodeIgnoreCase`, `existsByFeeCodeIgnoreCaseAndFeeIdNot`
  - `repository/SpecialtyRepository.java`: `findById`
- **DTOs**: `dto/request/ConsultationFeeRequest.java` → `dto/response/ConsultationFeeResponse.java`
- **Mapper**: `mapper/ConsultationFeeMapper.java`
- **Entity**: `entity/ConsultationFee.java` (`consultation_fee`, có `@PrePersist`, `@PreUpdate`), `entity/Specialty.java`

---

### 3.4 Module `Pharmacy` (Người 2 — Issues #27, #28, #43)

#### `MedicineController` (5 endpoints — Issue #27)
- **Controller**: `controller/MedicineController.java`
- **Service**: `service/MedicineService.java` → `service/impl/MedicineServiceImpl.java`
- **Repository & queries**:
  - `repository/MedicineRepository.java`: `findAllByIsActiveOrderByMedicineNameAsc(1)`, `findByMedicineIdAndIsActive(id, 1)`, `save`, `existsByMedicineNameIgnoreCase`, `existsByMedicineNameIgnoreCaseAndMedicineIdNot`
  - `repository/MedicineLotRepository.java`: `findAllByMedicineIdAndIsActiveForUpdate(id, 1)` (`@Lock(PESSIMISTIC_WRITE)`)
- **DTOs**: `dto/request/MedicineRequest.java` → `dto/response/MedicineResponse.java`
- **Mapper**: `mapper/MedicineMapper.java`
- **Entity**: `entity/Medicine.java` (`MEDICINE`), `entity/MedicineLot.java` (`MEDICINE_LOT`)

#### `MedicineLotController` (5 endpoints — Issue #28)
- **Controller**: `controller/MedicineLotController.java`
- **Service**: `service/MedicineLotService.java` → `service/impl/MedicineLotServiceImpl.java`
- **Repository & queries**:
  - `repository/MedicineLotRepository.java`: `findAllByIsActiveOrderByExpiryDateAsc(1)`, `findAllByMedicine_MedicineIdAndIsActiveOrderByExpiryDateAsc(medicineId, 1)`, `findByMedicineLotIdAndIsActive(id, 1)`, `save`, `existsByMedicine_MedicineIdAndLotNumberIgnoreCase`, `existsByMedicine_MedicineIdAndLotNumberIgnoreCaseAndMedicineLotIdNot`
  - `repository/MedicineRepository.java`: `findByMedicineIdAndIsActive(medicineId, 1)`
- **DTOs**: `dto/request/MedicineLotRequest.java` → `dto/response/MedicineLotResponse.java`
- **Mapper**: `mapper/MedicineLotMapper.java`
- **Entity**: `entity/MedicineLot.java` (`MEDICINE_LOT`, có `@PrePersist` gán `importDate`), `entity/Medicine.java`

#### `PrescriptionController` (7 endpoints — Issue #43)
- **Controller**: `controller/PrescriptionController.java`
- **Service**: `service/PrescriptionService.java` → `service/impl/PrescriptionServiceImpl.java`
- **Repository & queries**:
  - `repository/PrescriptionRepository.java`: `findAllByIsActiveOrderByCreatedAtDesc(1)`, `findByPrescriptionIdAndIsActive(id, 1)`, `findByMedicalRecord_MedicalRecordIdAndIsActive(medRecordId, 0|1)`, `existsByMedicalRecord_MedicalRecordIdAndIsActive(medRecordId, 1)`, `save`
  - `repository/MedicalRecordRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`)
  - `repository/MedicineRepository.java`: `findByMedicineIdAndIsActive(medicineId, 1)`
  - `repository/MedicineLotRepository.java`: `findAllByMedicineIdAndIsActiveForUpdate(medicineId, 1)` (`@Lock(PESSIMISTIC_WRITE)`)
  - `repository/PaymentRecordRepository.java`: `findByPrescription_PrescriptionId`, `save`
  - `repository/PatientRepository.java`: `findByAccount_Email`
- **DTOs**: `dto/request/PrescriptionRequest.java`, `dto/request/PrescriptionDetailRequest.java` → `dto/response/PrescriptionResponse.java`, `dto/response/PrescriptionDetailResponse.java`
- **Mappers**: `mapper/PrescriptionMapper.java`, `mapper/PrescriptionDetailMapper.java`
- **Entities/Enums**: `entity/Prescription.java` (`prescription`, `@PrePersist`, `@PreUpdate`), `entity/PrescriptionDetail.java` (`prescription_detail`), `entity/MedicalRecord.java`, `entity/Medicine.java`, `entity/MedicineLot.java`, `entity/PaymentRecord.java`, `entity/Patient.java`, `entity/enums/MedicalRecordStatus.java`, `entity/enums/PaymentStatus.java`

---

### 3.5 Module `Auth` (Người 3 — Issue #29)

#### `AuthController` (8 endpoints)
- **Controller**: `controller/AuthController.java`
- **Service**: `service/AuthService.java` → `service/impl/AuthServiceImpl.java`
- **Cross-module / Helper services**:
  - `service/EmailService.java` → `service/impl/EmailServiceImpl.java` (`JavaMailSender`, `ServletUriComponentsBuilder`)
  - `security/JwtServiceInterface.java` → `security/JwtServiceImpl.java`
  - `PasswordEncoder` (`BCryptPasswordEncoder` trong `SecurityConfig`)
  - `GoogleIdTokenVerifier` (`com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier`)
- **Repository & queries**:
  - `repository/AccountRepository.java`: `existsByEmail`, `findByEmail`, `findByGoogleId`, `findByEmailAndIsActive(email, 1)`, `save`
  - `repository/RoleRepository.java`: `findByRoleName("PATIENT")`
  - `repository/PatientRepository.java`: `save`
- **DTOs**:
  - Requests: `RegisterRequest`, `AuthRequest`, `GoogleLoginRequest`, `ForgotPasswordRequest`, `ResetPasswordRequest`, `ChangePasswordRequest`
  - Responses: `RegisterResponse`, `AuthResponse`, `String` (text/HTML), `Void`
- **Mapper**: Không có class Mapper riêng.
- **Entities**: `entity/Account.java` (`ACCOUNT`), `entity/Role.java` (`ROLE`), `entity/Patient.java` (`PATIENT`)

---

### 3.6 Module `Account` (Người 3 — Issue #30)

#### `AccountController` (6 endpoints)
- **Controller**: `controller/AccountController.java`
- **Service**: `service/AccountService.java` → `service/impl/AccountServiceImpl.java`
- **Helpers**: `PasswordEncoder` (`BCryptPasswordEncoder`)
- **Repository & queries**:
  - `repository/AccountRepository.java`: `findAllByIsActive(1, pageable)`, `findById`, `existsByEmail`, `findByEmailAndIsActive(email, 1)`, `save`
  - `repository/RoleRepository.java`: `findById`
  - Actor repositories (tạo actor khi `create`, riêng `delete` chỉ gọi `doctorRepository` và `patientRepository`; `AccountMapper` gọi 6 repository trừ `AdministratorRepository`):
    - `repository/DoctorRepository.java`: `findByAccount_AccountId`, `save`
    - `repository/PatientRepository.java`: `findByAccount_AccountId`, `save`
    - `repository/ReceptionistRepository.java`: `findByAccount_AccountId`, `save`
    - `repository/PharmacistRepository.java`: `findByAccount_AccountId`, `save`
    - `repository/TechnicianRepository.java`: `findByAccount_AccountId`, `save`
    - `repository/AccountantRepository.java`: `findByAccount_AccountId`, `save`
    - `repository/AdministratorRepository.java`: `save` (chỉ gọi trong `AccountServiceImpl#create`)
- **DTOs**: `dto/request/AccountRequest.java` → `dto/response/AccountResponse.java`
- **Mapper**: `mapper/AccountMapper.java` (inject 6 actor repos, **không** inject `AdministratorRepository`)
- **Entities**: `Account`, `Role`, `Doctor`, `Patient`, `Receptionist`, `Pharmacist`, `Technician`, `Accountant`, `Administrator`

---

### 3.7 Module `Staff` (Người 3 — Issues #31–#36)

#### `DoctorController` (7 endpoints — Issue #31)
- **Controller**: `controller/DoctorController.java`
- **Service**: `service/DoctorService.java` → `service/impl/DoctorServiceImpl.java`
- **Repository & queries**:
  - `repository/DoctorRepository.java`: `findAll(Pageable)`, `findById`, `findByAccount_AccountId`, `findByAccount_Email`, `existsByAccount_AccountId`, `existsByLicenseNum`, `existsByLicenseNumAndDoctorIdNot`, `existsByIdentityNum`, `existsByIdentityNumAndDoctorIdNot`, `save`
  - `repository/AccountRepository.java`: `findById`
  - `repository/SpecialtyRepository.java`: `findById`
- **DTOs**: `dto/request/DoctorRequest.java` → `dto/response/DoctorResponse.java`
- **Mapper**: `mapper/DoctorMapper.java`
- **Entities**: `Doctor`, `Account`, `Specialty`

#### `AdministratorController` (7 endpoints — Issue #32)
- **Controller**: `controller/AdministratorController.java`
- **Service**: `service/AdministratorService.java` → `service/impl/AdministratorServiceImpl.java`
- **Repository & queries**:
  - `repository/AdministratorRepository.java`: `findAll(Pageable)`, `findById`, `findByAccount_Email`, `existsByAccount_AccountId`, `existsByIdentityNum`, `existsByIdentityNumAndAdministratorIdNot`, `save`
  - `repository/AccountRepository.java`: `findById`
- **DTOs**: `dto/request/AdministratorRequest.java` → `dto/response/AdministratorResponse.java`
- **Mapper**: `mapper/AdministratorMapper.java`
- **Entities**: `Administrator`, `Account`

#### `ReceptionistController` (7 endpoints — Issue #33)
- **Controller**: `controller/ReceptionistController.java`
- **Service**: `service/ReceptionistService.java` → `service/impl/ReceptionistServiceImpl.java`
- **Repository & queries**:
  - `repository/ReceptionistRepository.java`: `findAll(Pageable)`, `findById`, `findByAccount_Email`, `existsByIdentityNumAndReceptionistIdNot`, `save`
  - `repository/AccountRepository.java`: `findById`
- **DTOs**: `dto/request/ReceptionistRequest.java` → `dto/response/ReceptionistResponse.java`
- **Mapper**: `mapper/ReceptionistMapper.java`
- **Entities**: `Receptionist`, `Account`

#### `TechnicianController` (7 endpoints — Issue #34)
- **Controller**: `controller/TechnicianController.java`
- **Service**: `service/TechnicianService.java` → `service/impl/TechnicianServiceImpl.java`
- **Repository & queries**:
  - `repository/TechnicianRepository.java`: `findAll(Pageable)`, `findById`, `findByAccount_Email`, `existsByIdentityNumAndTechnicianIdNot`, `save`
  - `repository/AccountRepository.java`: `findById`
- **DTOs**: `dto/request/TechnicianRequest.java` → `dto/response/TechnicianResponse.java`
- **Mapper**: `mapper/TechnicianMapper.java`
- **Entities**: `Technician`, `Account`

#### `PharmacistController` (7 endpoints — Issue #35)
- **Controller**: `controller/PharmacistController.java`
- **Service**: `service/PharmacistService.java` → `service/impl/PharmacistServiceImpl.java`
- **Repository & queries**:
  - `repository/PharmacistRepository.java`: `findAll(Pageable)`, `findById`, `findByAccount_Email`, `existsByIdentityNumAndPharmacistIdNot`, `existsByLicenseNumAndPharmacistIdNot`, `save`
  - `repository/AccountRepository.java`: `findById`
- **DTOs**: `dto/request/PharmacistRequest.java` → `dto/response/PharmacistResponse.java`
- **Mapper**: `mapper/PharmacistMapper.java`
- **Entities**: `Pharmacist`, `Account`

#### `AccountantController` (6 endpoints, không có POST — Issue #36)
- **Controller**: `controller/AccountantController.java`
- **Service**: `service/AccountantService.java` → `service/impl/AccountantServiceImpl.java`
- **Repository & queries**:
  - `repository/AccountantRepository.java`: `findAll(Pageable)`, `findById`, `findByAccount_Email`, `existsByIdentityNumAndAccountantIdNot`, `save`
- **DTOs**: `dto/request/AccountantRequest.java` → `dto/response/AccountantResponse.java`
- **Mapper**: `mapper/AccountantMapper.java`
- **Entities**: `Accountant`, `Account`

---

### 3.8 Module `Patient` (Người 3 — Issues #37, #38)

#### `PatientController` (8 endpoints — Issue #37)
- **Controller**: `controller/PatientController.java`
- **Service**: `service/PatientService.java` → `service/impl/PatientServiceImpl.java`
- **Repository & queries**:
  - `repository/PatientRepository.java`: `findAllByIsActive(1, Pageable)`, `findById`, `findByAccount_Email`, `existsByAccount_AccountId`, `existsByIdentityNum`, `existsByIdentityNumAndPatientIdNot`, `findByIdentityNumOrPhone(@Query trim exact)`, `save`
  - `repository/AccountRepository.java`: `findById`
- **DTOs**: `dto/request/PatientRequest.java` → `dto/response/PatientResponse.java`
- **Mapper**: `mapper/PatientMapper.java` (có `normalizeGender`: `"NAM"->MALE`, `"NỮ"->FEMALE`, `"KHÁC"->OTHER`)
- **Entities**: `Patient`, `Account`

#### `PatientInsuranceController` (4 endpoints — Issue #38)
- **Controller**: `controller/PatientInsuranceController.java`
- **Service**: `service/PatientInsuranceService.java` → `service/impl/PatientInsuranceServiceImpl.java`
- **Repository & queries**:
  - `repository/PatientInsuranceRepository.java`: `findAllByPatient_PatientId`, `findById`, `save`, `deleteById`, `existsByInsuranceNum`, `existsByInsuranceNumAndPatientInsuranceIdNot`, `existsByPatient_PatientIdAndStatus`
  - `repository/PatientRepository.java`: `existsById`, `findById`
- **DTOs**: `dto/request/PatientInsuranceRequest.java` → `dto/response/PatientInsuranceResponse.java`
- **Mapper**: `mapper/PatientInsuranceMapper.java`
- **Entities**: `PatientInsurance`, `Patient`

---

### 3.9 Module `Payment` (Người 3 — Issue #44)

#### `PaymentRecordController` (6 endpoints)
- **Controller**: `controller/PaymentRecordController.java`
- **Service**: `service/PaymentRecordService.java` → `service/impl/PaymentRecordServiceImpl.java`
- **Cross-module services**:
  - `service/MedicalRecordBillingService.java` (`MedicalRecordBillingServiceImpl#syncBilling` được gọi trong `recordMedicalRecordCashPayment`)
- **Repository & queries**:
  - `repository/PaymentRecordRepository.java`: `findAllByFilters(@Query)`, `findById`, `findByMedicalRecordIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `findByPrescriptionIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `save`
  - `repository/PaymentTransactionRepository.java`: `findByPaymentRecord_PaymentRecordIdOrderByTransactionDateDesc`, `findBySepayTransactionId`, `save`
  - `repository/MedicalRecordRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `save`, `saveAndFlush`
  - `repository/AccountRepository.java`: `findById`
  - `repository/PatientRepository.java`: `findByAccount_Email`
  - `repository/LabTestRequestRepository.java`: `findByMedRecord_MedicalRecordId`, `save`
  - `repository/MedicalServiceRequestRepository.java`: `findByMedRecord_MedicalRecordId`, `save`
- **DTOs**: `RecordMedicalRecordPaymentRequest`, `SepayWebhookRequest` → `PaymentRecordResponse`, `PaymentTransactionResponse` (webhook trả `Map<String, Object>`)
- **Mapper**: `mapper/PaymentRecordMapper.java`
- **Entities/Enums**: `PaymentRecord` (`@PrePersist`, `@PreUpdate`), `PaymentTransaction` (`@PrePersist`), `MedicalRecord`, `Appointment`, `Prescription`, `LabTestRequest`, `MedicalServiceRequest`, `Account`, `Patient`, `PaymentStatus`, `PaymentTransactionStatus`, `MedicalRecordStatus`

---

### 3.10 Module `Scheduling` (Người 1 — Issue #11)

#### `DoctorScheduleController` (6 endpoints)
- **Controller**: `controller/DoctorScheduleController.java`
- **Service**: `service/DoctorScheduleService.java` → `service/impl/DoctorScheduleServiceImpl.java`
- **Thư viện ngoài**: Apache POI (`WorkbookFactory`, `DateUtil` cho `/import`)
- **Repository & queries**:
  - `repository/DoctorScheduleRepository.java`: `findAllByFilters(@Query)`, `findById`, `existsByDoctor_DoctorIdAndScheduleDateAndShift`, `existsByDoctor_DoctorIdAndScheduleDateAndShiftAndDoctorScheduleIdNot`, `existsByRoom_RoomIdAndScheduleDateAndShift`, `existsByRoom_RoomIdAndScheduleDateAndShiftAndDoctorScheduleIdNot`, `saveAndFlush`
  - `repository/DoctorRepository.java`: `findById`, `findByAccount_AccountId`, `findActiveByFullName(@Query)`, `save`
  - `repository/RoomRepository.java`: `findById`, `findByRoomCodeNormalized(@Query)`
- **DTOs**: `CreateDoctorScheduleRequest`, `UpdateDoctorScheduleRequest`, `MultipartFile` (`file`) → `DoctorScheduleResponse`, `DoctorScheduleImportResponse`
- **Mapper**: `mapper/DoctorScheduleMapper.java`
- **Entities/Enums**: `DoctorSchedule` (`@Version`, `@PrePersist`, `@PreUpdate`), `Doctor`, `Account`, `Room`, `Branch`, `Specialty`, `ShiftType`

---

### 3.11 Module `Appointment` (Người 1 — Issues #12, #13, #46)

#### `AppointmentController` (9 endpoints)
- **Controller**: `controller/AppointmentController.java`
- **Service**: `service/AppointmentService.java` → `service/impl/AppointmentServiceImpl.java`
- **Cross-module service từ controller**: `AppointmentController#handleSepayWebhook` gọi trực tiếp `PaymentRecordService#confirmMedicalRecordPaymentFromSepayWebhook` (khi mã bắt đầu `MR-`) hoặc `PaymentRecordService#confirmPrescriptionPaymentFromSepayWebhook` (khi mã bắt đầu `PR-`), còn lại gọi `AppointmentService#confirmPaymentFromSepayWebhook`.
- **Scheduler (không endpoint, Issue #46)**: `scheduler/AppointmentPaymentReservationScheduler.java` (`@Scheduled` 60000ms) → `AppointmentService#expirePendingPaymentReservations()`
- **Repository & queries**:
  - `repository/AppointmentRepository.java`: `findById`, `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `findByAppointmentCodeForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `findExpiredPaymentReservationsForUpdate` (`@Lock(PESSIMISTIC_WRITE)` - dùng bởi scheduler), `findAllByFilters(@Query)`, `findFirstByPatient_PatientIdAndStatusIn`, `existsByAppointmentCode`, `save`, `saveAndFlush`
  - `repository/PatientRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`)
  - `repository/DoctorScheduleRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`)
  - `repository/ConsultationFeeRepository.java`: `findById`, `findFirstBySpecialtyRef_SpecialtyIdAndIsActive`
  - `repository/PaymentRecordRepository.java`: `findByAppointmentIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `save`
  - `repository/PaymentTransactionRepository.java`: `findBySepayTransactionId`, `save`
  - `repository/AccountRepository.java`: `findById`
- **DTOs**: `CreateAppointmentRequest`, `CreateWalkInAppointmentRequest`, `ConfirmManualPaymentRequest`, `SepayWebhookRequest` → `AppointmentResponse` (webhook trả `Map<String, Object>`)
- **Mapper**: `mapper/AppointmentMapper.java`
- **Entities/Enums**: `Appointment` (`@Version`, `@PrePersist`, `@PreUpdate`), `Patient`, `DoctorSchedule` (`@Version`), `ConsultationFee`, `PaymentRecord`, `PaymentTransaction`, `Account`, `AppointmentStatus`, `PaymentStatus`, `PaymentTransactionStatus`, `ShiftType`

---

### 3.12 Module `MedicalRecord` (Người 4 — Issues #39, #22, #23)

#### `MedicalRecordController` (6 endpoints — Issue #39)
- **Controller**: `controller/MedicalRecordController.java`
- **Service**: `service/MedicalRecordService.java` → `service/impl/MedicalRecordServiceImpl.java`
- **Cross-module / Internal module services**:
  - `service/MedicalRecordBillingService.java` → `service/impl/MedicalRecordBillingServiceImpl.java` (Issue #22)
  - `service/MedicalRecordWorkflowService.java` → `service/impl/MedicalRecordWorkflowServiceImpl.java` (Issue #23)
- **Repository & queries**:
  - `MedicalRecordServiceImpl`:
    - `repository/MedicalRecordRepository.java`: `existsByAppointment_AppointmentId`, `findById`, `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `findAllByFilters(@Query)`, `save`, `saveAndFlush`
    - `repository/AppointmentRepository.java`: `findById`
    - `repository/DoctorRepository.java`: `findByAccount_AccountId`
    - `repository/AccountRepository.java`: `findByEmail`
    - `repository/PatientRepository.java`: `findByAccount_Email`
  - `MedicalRecordBillingServiceImpl` (không có endpoint riêng):
    - `repository/MedicalRecordRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `save`
    - `repository/LabTestRequestRepository.java`: `sumTotalPriceByMedicalRecordId(@Query)`
    - `repository/MedicalServiceRequestRepository.java`: `sumTotalPriceByMedicalRecordId(@Query)`
    - `repository/PaymentRecordRepository.java`: `findByMedicalRecord_MedicalRecordId`, `findByMedicalRecordIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `save`
  - `MedicalRecordWorkflowServiceImpl` (không có endpoint riêng):
    - `repository/MedicalRecordRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `save`
    - `repository/LabTestRequestRepository.java`: `countByMedRecord_MedicalRecordIdAndStatusNot`
    - `repository/MedicalServiceRequestRepository.java`: `countByMedRecord_MedicalRecordIdAndStatusNot`
    - `repository/PaymentRecordRepository.java`: `findByMedicalRecord_MedicalRecordId`
- **DTOs**: `CreateMedicalRecordRequest`, `UpdateMedicalRecordRequest` → `MedicalRecordResponse`
- **Mapper**: `mapper/MedicalRecordMapper.java`
- **Entities/Enums**: `MedicalRecord` (`@Version`, `@PrePersist`, `@PreUpdate`), `Appointment`, `Doctor`, `Patient`, `Account`, `PaymentRecord`, `MedicalRecordStatus`, `MedicalRecordConclusionType`, `AppointmentStatus`, `PaymentStatus`, `LabTestRequestStatus`, `MedicalServiceRequestStatus`

---

### 3.13 Module `LabTestRequest` (Người 4 — Issue #40)

#### `LabTestRequestController` (9 endpoints) & `LabTestResultController` (1 endpoint)
- **Controllers**: `controller/LabTestRequestController.java` (9 endpoints gồm `uploadPdf` và `downloadPdf` xử lý file trực tiếp tại controller trên thư mục `uploads/lab`), `controller/LabTestResultController.java` (1 endpoint)
- **Service**: `service/LabTestRequestService.java` → `service/impl/LabTestRequestServiceImpl.java`
- **Cross-module services**:
  - `service/MedicalRecordBillingService.java` (`syncBilling`)
  - `service/MedicalRecordWorkflowService.java` (`validateCanCreateRequest`, `validateCanUpdateRequest`, `completeIfReady`)
- **Repository & queries**:
  - `repository/LabTestRequestRepository.java`: `findById`, `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `findByMedRecord_MedicalRecordId(Long)`, `findByMedRecord_MedicalRecordId(Long, Pageable)`, `findByMedRecord_MedicalRecordIdAndStatus`, `findByStatusAndPaymentStatus`, `findByPaymentStatus`, `save`
  - `repository/LabTestResultRepository.java`: `findById`, `findByLabTestRequest_LabTestRequestId`, `save`
  - `repository/MedicalRecordRepository.java`: `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`)
  - `repository/LabTestRepository.java`: `findById`
- **DTOs**:
  - Requests: `CreateLabTestRequestRequest`, `UpdateLabTestRequestStatusRequest`, `CreateLabTestResultRequest`, `UpdateLabTestResultRequest`, `MultipartFile` (`file`)
  - Responses: `ApiResponse<LabTestRequestResponse>`, `ApiResponse<Page<LabTestRequestResponse>>`, `ApiResponse<List<LabTestRequestResponse>>`, `ApiResponse<LabTestResultResponse>`, `ApiResponse<String>`, `Resource` (PDF)
- **Mappers**: `mapper/LabTestRequestMapper.java`, `mapper/LabTestResultMapper.java`
- **Entities/Enums**: `LabTestRequest` (`@PrePersist`, `@PreUpdate`), `LabTestRequestItem`, `LabTestRequestItemId`, `LabTestResult` (`@PrePersist`), `MedicalRecord`, `LabTest`, `LabTestRequestStatus`, `PaymentStatus`

---

### 3.14 Module `MedicalServiceRequest` (Người 4 — Issue #41)

#### `MedicalServiceRequestController` (8 endpoints) & `MedicalServiceResultController` (1 endpoint)
- **Controllers**: `controller/MedicalServiceRequestController.java` (8 endpoints gồm `uploadPdf` và `downloadPdf` xử lý file trực tiếp tại controller trên thư mục `uploads/service`), `controller/MedicalServiceResultController.java` (1 endpoint)
- **Service**: `service/MedicalServiceRequestService.java` → `service/impl/MedicalServiceRequestServiceImpl.java`
- **Cross-module services**:
  - `service/MedicalRecordBillingService.java` (`syncBilling`)
  - `service/MedicalRecordWorkflowService.java` (`validateCanCreateRequest`, `validateCanUpdateRequest`, `completeIfReady`)
- **Repository & queries**:
  - `repository/MedicalServiceRequestRepository.java`: `findById`, `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`), `findByMedRecord_MedicalRecordId(Long, Pageable)`, `findByMedRecord_MedicalRecordIdAndStatus`, `findByStatusAndPaymentStatus`, `findByPaymentStatus`, `save`
  - `repository/MedicalServiceResultRepository.java`: `findById`, `findByMedicalServiceRequest_MedServiceRequestId`, `save`
  - `repository/MedicalRecordRepository.java`: `findById`, `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`)
  - `repository/MedicalServiceRepository.java`: `findById`
- **DTOs**:
  - Requests: `CreateMedicalServiceRequestRequest`, `UpdateMedicalServiceRequestStatusRequest`, `UpdateMedicalServiceResultRequest`, `MultipartFile` (`file`)
  - Responses: `ApiResponse<MedicalServiceRequestResponse>`, `ApiResponse<Page<MedicalServiceRequestResponse>>`, `ApiResponse<MedicalServiceResultResponse>`, `ApiResponse<String>`, `Resource` (PDF)
- **Mapper**: Không có class Mapper riêng; helper nội bộ `MedicalServiceRequestServiceImpl#mapToResponse` và `mapToResultResponse`.
- **Entities/Enums**: `MedicalServiceRequest` (`@PrePersist`, `@PreUpdate`), `MedicalServiceRequestItem`, `MedicalServiceRequestItemId`, `MedicalServiceResult` (`@PrePersist`), `MedicalRecord`, `MedicalService`, `MedicalServiceRequestStatus`, `PaymentStatus`

---

### 3.15 Module `Admission` (Người 4 — Issue #42)

#### `AdmissionController` (8 endpoints)
- **Controller**: `controller/AdmissionController.java`
- **Service**: `service/AdmissionService.java` → `service/impl/AdmissionServiceImpl.java`
- **Repository & queries**:
  - `repository/AdmissionRequestRepository.java`: `findAll`, `findById`, `findAllByPatient_PatientId`, `existsByMedicalRecord_MedicalRecordId`, `save`
  - `repository/AdmissionRecordRepository.java`: `findAllByAdmissionRequest_AdmissionId`, `findById`, `save`
  - `repository/PatientRepository.java`: `existsById`, `findById`
  - `repository/MedicalRecordRepository.java`: `findById`
  - `repository/BedRepository.java`: `findById`, `save`
- **DTOs**: `AdmissionRequestRequest`, `AdmissionStatusUpdateRequest`, `AdmissionRecordRequest` → `AdmissionRequestResponse`, `AdmissionRecordResponse`
- **Mappers**: `mapper/AdmissionRequestMapper.java`, `mapper/AdmissionRecordMapper.java`
- **Entities/Enums**: `AdmissionRequest`, `AdmissionRecord` (`@PrePersist`), `Patient`, `MedicalRecord`, `Bed`, `Bed.BedStatus`, `Room`, `AdmissionStatus`, `MedicalRecordStatus`

---

### 3.16 Module `Report` (Người 4 — Issue #45)

#### `RevenueReportController` (1 endpoint)
- **Controller**: `controller/RevenueReportController.java`
- **Service**: `service/RevenueReportService.java` → `service/impl/RevenueReportServiceImpl.java`
- **Repository & queries**:
  - `repository/PaymentTransactionRepository.java`: `findSuccessfulRevenueTransactions(@Query)`
  - `repository/MedicineLotRepository.java`: `findAllByImportDateBetween(@Query)`
- **DTOs**: Query params (`fromDate`, `toDate`, `gateway`, `ownerType`) → `RevenueReportResponse`, `RevenueBreakdownResponse`
- **Mapper**: Không có class Mapper riêng; tổng hợp trực tiếp trong `RevenueReportServiceImpl`.
- **Entities/Enums**: `PaymentTransaction`, `PaymentRecord`, `MedicineLot`, `PaymentTransactionStatus`, `RevenueOwnerType`

---

## 4. Thành phần không được gọi bởi bất kỳ Controller nào

Đã xác minh từ source baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`:
1. `dto/request/LabTestDTO.java`: không được import/sử dụng (thay thế bởi `LabTestRequest.java`).
2. `MedicalRecordService#validateEligibleForAdmission(Long)` (`MedicalRecordServiceImpl.java:163-168`): không có caller nào gọi (kể cả `AdmissionServiceImpl`).
3. Một số method repository khai báo nhưng chưa có caller:
   - `RolePermissionRepository#findAllByRole_RoleId(Long, Pageable)`
   - `DoctorRepository#findAllByIsActive(Integer)` và `findAllByIsActive(Integer, Pageable)`
   - `AppointmentRepository#findByAppointmentCode(String)`, `existsBySepayTransactionId(Long)`, `findBySepayTransactionId(Long)`
   - `PaymentRecordRepository#findByAppointment_AppointmentId(Long)`
   - `PrescriptionDetailRepository` (không được inject ở service nào)
   - `LabTestRequestRepository#findByStatus`, `countByMedRecord_MedicalRecordId`
   - `MedicalServiceRequestRepository#findByStatus`, `countByMedRecord_MedicalRecordId`
