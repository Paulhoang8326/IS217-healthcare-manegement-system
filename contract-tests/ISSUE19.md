# Issue #19 — Scheduling / Appointment draft

Phần tiếp theo MedicalRecord/Billing/Workflow nằm ở [MEDICAL_RECORD19.md](MEDICAL_RECORD19.md).
LabTestRequest/Result/PDF nằm ở [LAB19.md](LAB19.md).
MedicalServiceRequest/Result/PDF nằm ở [SERVICE19.md](SERVICE19.md).
Admission nằm ở [ADMISSION19.md](ADMISSION19.md).
Revenue/Report nằm ở [REVENUE19.md](REVENUE19.md).
Tổng đã chuẩn bị **49/49 endpoint chính**; audit toàn bộ tại
[evidence/issue19-completion/STATUS.md](evidence/issue19-completion/STATUS.md).
Rà soát cuối và chạy mới toàn bộ: [FINAL_REVIEW19](evidence/issue19-completion/FINAL_REVIEW19.md).
PHP parity chưa đạt; các con số dưới đây chỉ cho Scheduling/Appointment.

Phạm vi được yêu cầu: 6 Scheduling API và 9 Appointment API, EP-146..EP-160.
Đây là **15/49 endpoint** của issue #19; 34 endpoint MedicalRecord/Lab/Service/Admission/Report
chưa được triển khai trong phần việc này. Không đánh dấu hoàn thành cả issue #19.

Theo yêu cầu chủ dự án: `main` giữ nguyên tại e186612; mọi file ở
`.drafts/issue-19/`, nhánh `codex/19-scheduling-appointment-contract` đã xóa.
Không commit/push/PR. Không sửa Java, backend PHP, frontend, Shared hoặc CI.

## Hợp đồng và nguồn

- Java pin: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`, schema V32.
- Issue [#19](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/19).
- Implementation: [#11](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/11),
  [#12](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/12),
  [#13](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/13).
- Dùng nguyên khung #18 từ nhánh `feat/18-contract-workflow`, không sửa source của
  fixture/reset/runner/comparator #18. Extension #19 có file riêng.
- Inventory/source map/quirks #17 được mang theo nguyên trạng:
  [ENDPOINTS.md](ENDPOINTS.md), [API_SOURCE_MAP.md](API_SOURCE_MAP.md), [QUIRKS.md](QUIRKS.md).
- Đã đối chiếu trực tiếp controller/service/repository/DTO/mapper trong archive Java pin;
  JAR clean-build, hash archive/JAR và thời gian capture được giữ trong report.

## File và ma trận

- [SCHEDULING_APPOINTMENT_MATRIX.md](SCHEDULING_APPOINTMENT_MATRIX.md): endpoint → case → issue implementation.
- [scheduling-appointment-cases.json](scheduling-appointment-cases.json): ID ổn định, status,
  category, expected text, alias sinh mới và whitelist field bất định của mỗi case.
- `collections/scheduling.postman_collection.json`: 108 request/case, 354 assertions.
- `collections/appointment.postman_collection.json`: 171 request/case, 583 assertions.
- `fixtures/scheduling-appointment.mjs`: 75 dòng tổng hợp thêm vào 105 dòng #18.
  Readback kiểm 496 giá trị khai báo (FK/code/date/status/price); không giả định ID hai DB bằng nhau.
- `fixtures/import19/`: 16 workbook/input cố định, sinh bằng `scripts/build-import19.mjs`.
  Không cần thêm dependency. File Excel dùng OOXML hợp lệ, có numeric date và inline string.

Hai collection có ma trận 7 role và anonymous trên mọi endpoint được bảo vệ; webhook public
có secret/header/transfer guards riêng. Guard case dùng DTO hợp lệ và ID không tồn tại
để không thay đổi dữ liệu trong ma trận quyền. Các success case riêng chứng minh business flow.

Scheduling: create/update/detail, date/range/doctor/room/AND/empty filters, thứ tự ngày tăng,
ordinal shift rồi doctor ID; conflict doctor/room; capacity dưới booking; validation/error parsing;
DELETE lịch tồn tại; Excel ISO/dd/MM/yyyy, serial date, SMART date, dòng trống,
tên trùng, missing doctor/room, invalid shift, corrupt file và CHECK capacity=0.

Appointment: online/walk-in/manual, lifecycle check-in/start/cancel, guard trạng thái,
một active appointment/patient, capacity, fee active/default/explicit khác specialty,
snapshot tên/giá không phụ thuộc fee hiện tại; filter AND/order; exact DTO keys/null/numbers/date.
Webhook APT/DK/content/description/code, case-insensitive transfer/code, header priority,
`Apikey ` đúng case, replay đổi code/amount, MR/PR dispatch, cross-owner duplicate,
real MR/PR payment và replay qua Payment service. Chỉ callback tổng hợp, không chuyển tiền thật.

## Chạy trong draft

Working directory: `.drafts/issue-19/contract-tests/`.
Nếu cần dựng lại môi trường, theo [RUNBOOK.md](RUNBOOK.md) của #18 với archive pin có sẵn.
Dùng project riêng `healthcare-contract18-clean-issue19`; các volume test đã tồn tại được ghi reused.
Không dùng `-RequireFresh` với cùng tên project đã có volume.

```powershell
node scripts/build-import19.mjs
node scripts/build-scheduling-appointment.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -Project healthcare-contract18-clean-issue19
node scripts/run19.mjs java scheduling
node scripts/run19.mjs java appointment
node scripts/run19.mjs local scheduling
node scripts/run19.mjs local appointment
node scripts/compare19.mjs scheduling
node scripts/compare19.mjs appointment
node scripts/test-report.mjs
node scripts/status19.mjs
```

Đọc exit code **từng lệnh**. Run/compare trả 1 nếu có mismatch hoặc DB readback fail.
Không lấy exit code của lệnh cuối thay cho kết quả toàn bộ chuỗi. Java chạy trước PHP;
không đổi expected để PHP pass. `run19` tự reset/seed và readback fixture trước mỗi collection,
gọi runner #18 giữ nguyên, rồi kiểm DB sau các workflow. Không chạy hai collection cùng target song song.

Newman trực tiếp vẫn dùng được sau khi seed extension:

```powershell
node scripts/fixtures19.mjs java
npx newman run collections/scheduling.postman_collection.json -e env/java.json --working-dir .
node scripts/fixtures19.mjs local
npx newman run collections/appointment.postman_collection.json -e env/local.json --working-dir .
```

Khi đưa source ra `contract-tests/` trong repo sau này, giao diện issue được giữ:
`npx newman run contract-tests/collections/<module>.postman_collection.json -e contract-tests/env/<env>.json --working-dir contract-tests`.
Ưu tiên runner #19 để có fixture identity guard, provenance, sanitized capture và DB readback.
Private env/token chỉ nằm trong draft ignored; không đưa raw env/request headers vào bàn giao.

## Quy tắc capture/compare

Capture giữ nguyên status, meaningful headers, JSON numbers lossless, null/extra/missing keys,
array order, text/charset/raw bytes và fractional seconds. Dùng comparator #18;
`compare19` chỉ bổ sung alias ID sinh mới, requestCode và timestamp được whitelist theo case.
ID vẫn phải JSON number, code APT đúng format và binding lặp; expiry được assert cách createdAt 10 phút.
Timestamp null giữ null, số chữ số phần lẻ giữ nguyên. ID trong lỗi chỉ alias khi toàn bộ message
khớp exact expected template; không thay số tùy tiện trong thông báo.
Không normalize giá tiền, status, enum, kết quả nghiệp vụ, CORS, charset hoặc độ chính xác ngày giờ.
Unit tests có mutation để xác nhận sai price/type/null/extra key/header/precision vẫn fail.

Report so sánh giữ đủ mọi mismatch. `headerOnlyMismatches` giúp phân biệt case chỉ khác header
với case còn khác payload/status; số này không biến header mismatch thành pass.

## Giới hạn nghiệm thu

- Không có 204 success cho DELETE-existing: service Java luôn ném BusinessException 400.
- Import có dòng hợp lệ chạm `CHK_SCHEDULE_CAPACITY` vì Java gán maxCapacity=0.
  Chỉ header/blank rows trả 201 với createdCount=0. Cả conflict doctor/room trong import
  bị bọc thành 400 `Lỗi khi đọc file Excel: ...`, khác CRUD 409. Giữ QN-04.
- Case rollback Excel xác nhận không có dòng nhập nào tồn tại sau lỗi CHECK. Vì dòng hợp lệ
  đầu tiên đã fail CHECK, không tuyên bố đã kiểm scenario nhiều dòng commit rồi rollback dòng sau.
- Manual cho phép PENDING đã quá timestamp reservation nếu job chưa chạy; webhook từ chối.
  Fixture Java tắt lịch quét thường xuyên theo cấu hình #18, không chỉnh source Java.
- Appointment không có version trong request DTO. Không thêm field giả hoặc endpoint test
  để ép stale version 409. Race, stale version, rollback cạnh tranh và job expiry thực
  là integration acceptance [#14](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/14),
  #46/#48, dùng lại ID/case/expected từ đây; chưa nhận là đã nghiệm thu concurrency trong #19.
- MR/PR PHP chờ `App\\Modules\\Payment\\Services\\PaymentRecordService` (#44).
  Case Java chạy service thật; không dùng stub để ghi PHP pass và không sửa module Payment.
- Kết quả và blocker hiện hành: [evidence/issue19/STATUS.md](evidence/issue19/STATUS.md).
  PHP assertions pass không đồng nghĩa parity nếu header/precision/body vẫn khác Java.

## Dừng môi trường

Dừng project đúng tên bằng Compose `down --remove-orphans`, **giữ volume**. Dừng đúng PID
trong `.runtime/java-process.json` sau khi kiểm command JAR/config và cổng 18019, không dừng Java khác.
Không dùng `down -v` hoặc reset DB ứng dụng. Main và draft #18 cũ luôn giữ nguyên.

## Final review additions

Scheduling also verifies today-inclusive creation, inactive doctor/account reactivation and
accountId fallback on both create/update; accountId is proven not to collide with doctorId.
All 10 collections have a fresh Java/PHP replay in FINAL_REVIEW19, including exact DB/fixture
bindings and independent comparator/PDF/reference recomputation. Original #18 files remain unchanged.
