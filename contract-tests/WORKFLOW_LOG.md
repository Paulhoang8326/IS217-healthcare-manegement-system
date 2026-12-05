# Workflow log — issue #18

Ngày: 2026-12-02, Asia/Saigon. Người được giao: `iamjudynguyen`, Người 3.

## Phạm vi

Chỉ xây khung contract test, fixture, env mẫu và capture baseline trong
`contract-tests/`. Không sửa code module backend, frontend hoặc workflow CI.
Không gửi comment, đóng issue, tạo PR hay push lên GitHub.

## Các bước đã thực hiện

1. Đọc issue #18 và kiểm tra dependency #17 đã merge vào `develop` qua PR #53.
2. Tạo nhánh `codex/issue-18-contract-framework` từ `origin/develop`, commit
   `8b2dbd8`. Không tạo commit mới trên nhánh này.
3. Tạo khung Node/Newman, khóa dependency bằng package-lock; tạo fixture tổng hợp,
   alias ID theo từng database, script chuẩn bị env và runner capture/compare.
4. Tạo Compose riêng `healthcare-contract18`, MySQL `healthcare_contract18`
   tại cổng 13318 và Oracle schema `CONTRACT18` tại cổng 15218.
   Cấu hình/mật khẩu được sinh riêng và giữ trong `.runtime/` bị Git bỏ qua.
5. Tìm repo Java trên máy, chỉ đọc và xuất commit baseline
   `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8` vào `.runtime/java`.
   Không chỉnh repo Java gốc.
6. Build Java thành công bằng JDK 21/Maven; Oracle chạy đủ 31 Flyway migration
   qua V32. Khởi động ứng dụng chưa hoàn tất do thiếu `spring.mail.from` trong
   cấu hình test. Không có capture baseline HTTP thành công.
7. Sửa độ dài mật khẩu test tổng hợp cho giới hạn Oracle. Tạo image PHP test
   bằng Dockerfile sẵn có. Cài Composer vào runtime riêng đang được thực hiện;
   chưa xác nhận migrate PHP, seed hoặc Newman live chạy thành công.
8. Người dùng yêu cầu dừng ngay, trở về `main`, giữ toàn bộ dưới dạng draft và
   xóa nhánh. Đã chuyển nguyên thư mục sang `.drafts/issue-18/contract-tests/`.

## Trạng thái khi dừng

- Nhánh hiện tại: `main`, commit ban đầu `e186612`.
- Nhánh `codex/issue-18-contract-framework` đã xóa.
- Java PID của lượt chạy đã dừng trước bước thu dọn.
- Lệnh Compose down không kết nối được Docker daemon (named pipe không tồn tại
  tại thời điểm thu dọn). Không xóa volume. Khi bật Docker lại, kiểm tra project
  `healthcare-contract18` và dừng/xóa container test nếu còn tồn tại.
- Chưa có unit test cho framework, chưa chạy so sánh Java/PHP, chưa nghiệm thu
  dữ liệu fixture đầy đủ. Các script trong draft cần được review và kiểm thử.
- Không công bố parity, không coi #18 hoàn tất.

## Việc còn lại nếu tiếp tục

- Hoàn thiện cấu hình startup Java và xác minh PHP runtime.
- Seed và kiểm tra fixture trên cả Oracle/MySQL, kiểm reset lặp lại và alias ID.
- Hoàn thiện env mẫu, normalization policy, runtime probes và kiểm thử framework.
- Chạy Newman trên hai backend, lưu baseline thực đã loại secret và phân biệt
  mismatch, kết quả pass và các case chưa chạy.
- Viết hướng dẫn chạy Windows/Docker, bàn giao cho #19/#20/#47 trong đúng ownership.

## Lượt sửa draft theo review — 2026-12-02

Yêu cầu: sửa lỗi và bổ sung #18 ngay trong draft, không tạo nhánh hay commit.
Khi bắt đầu, checkout đã là `feat/18-contract-workflow` do người dùng tạo;
giữ nguyên checkout đó. Không sửa file được Git theo dõi, không tạo nhánh,
commit, push, PR hoặc comment issue. Mọi thay đổi source nằm dưới `.drafts/issue-18`.

### Sửa lỗi và hoàn thiện khung

- Sửa fixture lab result sang `result_date`; thêm 90 dòng fixture tổng hợp,
  mã MR/PR gắn với ID được cấp riêng; phí online nguyên để webhook Long có thể trả đúng số tiền.
- Thêm transaction trước biên ngày, đầu ngày, cuối ngày, sau biên và FAILED trong
  ngày; thêm ngày nhập lot trước/trong/sau ngày báo cáo. Không viết bộ test report #19 thay owner.
- Capture số JSON chính xác theo decimal token; ghi number provenance để không
  nhầm number với object/string. Giữ null, extra keys, array order và phần lẻ giây.
- Redact secret/JWT chỉ để lưu an toàn; report có redaction bị chặn làm parity
  evidence. Chưa triển khai token-return contract của #20; không so token đã che.
- Bổ sung CORS credentials/expose headers; whitelist ID và ID trong tên file PDF.
- Regenerate bootstrap, runtime-probes, controlled-smoke, env mẫu và normalization.json.
- Viết regression test cho framework, command bàn giao và inventory 194 endpoint
  có case đã chạy hoặc còn pending. Không yêu cầu đủ 194 endpoint pass trong #18.

### Môi trường và lỗi gặp khi chạy

- Bật Docker Desktop, dùng lại đúng project/schema test `healthcare-contract18`.
- Dependency PHP giải nén trên bind mount Windows timeout sau 300 giây. Đổi riêng
  vendor test sang Docker named volume `phpvendor18`; source backend vẫn read-only.
  Composer install và migration MySQL test sau đó hoàn tất.
- Xác minh git archive Java đúng commit b5c002b; thêm provenance SHA256.
  Sửa pipe get-tar-commit-id trên Windows để chỉ gửi 1024 byte header.
- Cấu hình Java đã bổ sung spring.mail.from còn thiếu ở lượt trước; startup thành công.
- Thêm SMTP sink loopback, không lưu nội dung thư/token và không gửi mail ra ngoài.

### Phát hiện từ Java runtime thực

- Validation body xảy ra trước method authorization: DTO rỗng khi POST schedule
  trả 400 JSON ngay cả khi role không đủ; sửa probe role dùng DTO hợp lệ để thật sự kiểm guard.
- change-password: body rỗng trả 400 JSON; DTO hợp lệ nhưng anonymous trả 403 text.
- DoctorResponse dùng key `active`; timestamp fixture giữ 6 chữ số fractional seconds.
- ADMIN không có patient profile nhận 404 ở MR/Prescription/Payment list.
- GET inactive doctor trả response kích hoạt nhưng Oracle read-only transaction
  không persist thay đổi: query DB sau GET vẫn is_active=0.

### Bằng chứng và giới hạn

- Log chỉ ghi bước đã thực hiện. Các report response-only sau lọc secret ở
  `contract-tests/evidence/`; STATUS.md ghi số pass/fail thực tế và blocker.
- Reset hai lần trên mỗi DB kiểm table counts và canonical fixture hash; không
  coi đây là thay thế kiểm tất cả giá trị field. So response HTTP được báo riêng.
- Google OAuth và provider mail/SePay thật chưa verified vì chưa có môi trường/
  credential test được cấp. Chỉ claim smoke tổng hợp qua HTTP/SMTP loopback.
- Các mismatch backend PHP được giữ lại, không sửa Shared/Auth/Staff/Lab của người
  khác, không đổi expected hay normalization để làm PHP pass.

### Kết quả cuối của lượt sửa

- 16 test framework pass; Java: 45 case / 116 assertions pass (bootstrap 25/66,
  runtime 15/36, smoke 5/14). SMTP sink nhận đúng 1 thư tổng hợp, nội dung bị bỏ.
- PHP đã chạy cùng 45 case: bootstrap 1 assertion lỗi, runtime 24 lỗi, smoke 7 lỗi;
  tất cả 0 transport error. Khác biệt CORS/charset/fraction và endpoint chưa port
  được giữ trong capture/comparison, không sửa implementation ngoài #18.
- Seed 90 dòng và reset 2 lần trên mỗi database pass kiểm counts/manifest.
- Evidence có inventory 194 endpoint: 17 endpoint có case đã chạy, 177 chưa chạy;
  không coi số endpoint có request là coverage đầy đủ mọi nhánh.
- Hoàn thành hướng dẫn tái lập và evidence/STATUS.md; không commit/push hay đổi nhánh.
- Google OAuth/provider mail/SePay thật vẫn chưa verified do thiếu môi trường
  credential test; đây là giới hạn được ghi rõ, không tạo kết quả giả.
- Đã dừng Java test server và Compose project healthcare-contract18 sau khi lưu
  evidence; giữ volume để tái lập, không dừng Docker Desktop hoặc container khác.

## Lượt sửa 8 thiếu sót và đưa vào nhánh hiện tại — 2026-12-03

Ủy quyền: chỉ issue #18 của Người 3; không tạo nhánh/commit. Sau final review,
đưa source/docs/evidence được chọn vào contract-tests/ trên nhánh hiện tại
feat/18-contract-workflow. Không đưa runtime, dependency, private env hoặc secret vào Git.

### 1. Charset và byte gốc

Text giải mã theo charset, ISO-8859-1 dùng Latin-1 thực; UTF-8 lỗi fail closed.
Giữ byte gốc trong capture. Regression tái hiện E9/F1 phải khác nhau. Redact cũng
xóa encoded copy của text secret, không chỉ che decoded body.

### 2. Fixture billing

Sửa tổng bệnh án theo tổng chỉ định, tạo invoice cho tất cả MR và appointment đã
trả tiền, thêm transaction cho khoản đã nhận. Fixture hiện 105 dòng; test kiểm
tổng tiền, received amount và invoice nhất quán, không chỉ SQL constraint.

### 3. Readback/reset

Đọc lại mọi field khai báo và cột default còn lại từ Oracle/MySQL; normalize PK/FK
và request code bằng alias; BCrypt check bằng password private rồi dùng marker.
So toàn bộ values qua hai lần reset và giữa hai DB. Probe cố ý tăng price nhưng
giữ count phải bị reject rồi rollback. Không lấy hash scenario đầu vào làm bằng
chứng thay thế dữ liệu thực.

### 4. Auth/ADMIN guard

Walk-in dùng DTO hợp lệ, patient không tồn tại để chạm business lookup sau guard.
Thêm ADMIN tới Doctor/Accountant/Patient me và negative unrelated-role guards.
Nguồn Java Accountant getMe thiếu profile ném RuntimeException/500, không phải
404; ghi expectation theo source/live response, không sửa hành vi này.

### 5. Volatile policies

JWT HS256 signature/claims/iat-exp/TTL/nbf/account alias được kiểm trước semantic
projection. Unknown claims giữ lại. Hỗ trợ now timestamp format/calendar/window/
fraction/order, UUID v4 và requestCode format/binding. Chỉ JWT có live login probe
trong lượt này; volatility còn lại có regression tests, không tự ghi live verified.

### 6. Nested JSON

Thêm live LabTestRequest probe với exact nested keys, null fields, item list và
numeric snapshot price; extra/missing keys vẫn fail, không normalize nghiệp vụ.

### 7. Google

Google fixtures empty/malformed là input thật của collection. Valid OAuth còn
blocker: audience/test account/consent/ID token/PII policy chưa cấp; readiness
report verified=false và exit 2. Không tạo JWT tự ký giả Google hợp lệ. Template
private config có sẵn; prepare có thể nhận audience từ file ignored, không sửa Java.

### 8. Setup mới và provenance

Clean build từ thư mục mới extract archive pin; ghi archive/JAR hash và JDK.
SkipBuild phải khớp build marker; capture ràng buộc process PID/JAR hash. Có
readiness deadline, schema/isolation queries và setup script tái lập.
Project volume mới đầu tiên phát hiện user Oracle tạo dở thiếu CREATE SESSION
do retry timeout. Đã sửa grant idempotent ngoài nhánh CREATE USER; chạy lại hồi
phục thành công. Tiếp tục kiểm toàn bộ setup trên project volume mới khác
healthcare-contract18-clean-dec03b; kết quả cuối ghi ở evidence/STATUS.md.

### Kiểm chứng và bàn giao

Regression mới có 29 tests pass ở thời điểm trước vòng live cuối. Giữ nguyên
mọi mismatch PHP hoặc blocker; không chuyển chúng thành pass để đủ checklist.
Tài liệu #17 (inventory/source map/quirks) được mang theo nguyên trạng làm input,
không phải thay đổi hợp đồng do #18 tự đặt. Source repo backend và CI không sửa.

### Kết quả live cuối — 2026-12-03

- Setup toàn bộ trên volume mới healthcare-contract18-clean-dec03b thành công:
  Oracle V32/31 Flyway migrations, MySQL last migration use_binary_collation và
  READ-COMMITTED được query thật; source/JAR hash gắn với từng capture.
- Fixture v2 có 105 dòng. Readback bao gồm cả default DB, không chỉ field khai báo.
  Hai lần reset mỗi DB và so chéo Oracle/MySQL pass; mutation price bị reject và rollback.
- Java: bootstrap 31 case / 82 assertion, runtime 18 / 45, smoke 6 / 17: toàn bộ
  55 case / 144 assertion pass, 0 transport error, 0 redaction.
- PHP: cùng 55 case đã chạy, bootstrap 14 assertion lỗi, runtime 31 lỗi,
  smoke 9 lỗi (54 assertion lỗi). So sánh strict cả 3 collection fail, không che
  khác biệt CORS/charset/fraction hoặc endpoint chưa có trong checkout.
- SMTP sink loopback pass một thư tổng hợp. Google empty/malformed được capture
  thật trên Java; valid OAuth vẫn blocked, verified=false, thiếu 4 prerequisite
  được ghi riêng. Không coi negative path là Google OAuth verified.
- Framework 31 regression tests pass. Kiểm syntax JavaScript/PowerShell pass.
- Inventory 194 endpoint: 23 có case Java đã gửi request, 171 chưa chạy; không
  gán coverage đầy đủ từng endpoint hoặc đưa phần #19/#20 vào phạm vi #18.
- final-audit.json chỉ xác nhận consistency của evidence; readyForFullAcceptance=false.
  Không đóng issue, không tạo PR hoặc commit. Không sửa backend/frontend/.github.

### Final review và đưa vào nhánh

- Đã copy source, docs, collection, fixture, env mẫu và evidence đã scan vào
  contract-tests/ trên feat/18-contract-workflow. Không copy node_modules,
  .runtime, private env, uploads hoặc raw logs.
- npm ci từ lockfile và 31 regression tests pass ngay tại thư mục được đưa vào nhánh.
- So file draft/nhánh và quét token/credential hiện tại: không phát hiện secret.
- Git diff staged phát hiện PDF xref có khoảng trắng bắt buộc; không trim byte
  PDF. Thêm .gitattributes binary cho PDF và LF cho source/JSON để tránh CRLF làm
  hỏng xref hoặc collection hash trên Windows. Kiểm diff staged sau sửa pass.
- Stage duy nhất contract-tests/; không tạo commit, nhánh hoặc PR. Kết quả
  Google blocked/PHP failed vẫn giữ nguyên, không tự đánh dấu nghiệm thu pass.
- Kiểm trực tiếp Git index cuối: 72 file, tất cả thuộc contract-tests/, không có
  private env/runtime/dependency hoặc credential/token hiện tại. Diff staged check pass.
  Đã dừng Java test và project healthcare-contract18-clean-dec03b, giữ volume.

### Sửa ba lỗi phát hiện khi rà soát staged — 2026-12-03

Phạm vi vẫn chỉ Người 3/issue #18. Không tạo nhánh, commit hoặc PR; không sửa
backend/frontend/CI. Thư mục contract-tests/ trên nhánh hiện tại là bản đang bàn giao.

1. Bổ sung compose.yml từ draft. File đã bị bỏ sót khi chuyển draft vào staged;
   kết quả chạy trong draft trước đó không đủ chứng minh bộ staged tự dựng được.
2. Bỏ điều kiện audit phụ thuộc hậu tố dec03b. Audit kiểm project test hợp lệ,
   schema/isolation và hash source/JAR của cả ba capture Java. Setup ghi Docker
   volume inspect trước/sau cho mysql18/oracle18/phpvendor18, gồm tên, nhãn và
   thời gian tạo. -RequireFresh từ chối volume tồn tại; reused/not-recorded không
   được đánh dấu fresh verified hoặc technicalChecksPassed. RUNBOOK đã cập nhật.
3. timestampNow dùng Date để kiểm calendar, giữ phần lẻ bằng BigInt nano giây
   để kiểm window/thứ tự. Đã thêm ca đảo thứ tự 6/9 chữ số trong cùng mili giây,
   thứ tự tiến và thời gian bằng nhau khác số chữ số lẻ.

Kiểm bước đầu: 38 regression tests pass; Compose config và syntax các script sửa
pass. Đang dựng lại từ contract-tests/ trên project mới
healthcare-contract18-clean-dec03c với -RequireFresh; kết quả live và index cuối
được ghi tiếp sau khi hoàn tất. Google positive/PHP parity chưa được đánh dấu pass.

### Kết quả kiểm chứng lại sau ba bản sửa — 2026-12-03

- Setup từ contract-tests/ trên nhánh hiện tại hoàn tất lúc
  2026-12-02T17:52:47.290Z (00:52:47 ngày 2026-12-03, Asia/Saigon).
  Project healthcare-contract18-clean-dec03c có before-inspect rỗng, after-inspect
  đủ ba volume với đúng tên/nhãn/thời gian tạo. Audit trả verified-new, không dùng
  tên project làm chứng cứ. Đã kiểm lại Oracle V32/31 migration và MySQL isolation.
- Gọi lại CLI begin với -RequireFresh trên volume vừa tạo bị từ chối đúng lý do;
  setup-state/setup-attempt giữ nguyên hash. Evidence: setup-guard.json.
- Mỗi DB reset/readback hai lần pass; so chéo Oracle/MySQL pass. Mutation price
  vẫn bị reject và rollback. Java cùng ba collection: 55 response/144 assertion,
  0 assertion failure, 0 transport error, 0 redaction. SMTP sink nhận đúng một thư.
- PHP cùng 55 response còn 14/31/9 assertion lỗi (54 tổng); cả ba comparison fail.
  Google positive vẫn blocked với bốn prerequisite thiếu. Replay lưu exit code
  từng command tại replay-exit-codes.json; không dùng exit code cuối để che fail.
- 38 framework tests pass sau sửa, gồm đảo thứ tự micro/nano giây và audit với tên
  project mặc định/tên mới. Đây là regression/harness, không phải PHP/provider pass.
- final-audit technicalChecksPassed=true cho kiểm framework/evidence; mục 8 có
  volume provenance verified-new, nhưng readyForFullAcceptance=false. Đã export
  23 report đã scan và tạo lại STATUS từ kết quả mới.
- Kiểm Git index: 77 file chỉ thuộc contract-tests/, 33 JSON parse được; hash
  collection và danh sách case khớp evidence, full reset readback nhất quán,
  PDF xref hợp lệ, không phát hiện secret/JWT hiện tại hoặc private env/runtime.
  Syntax 30 JavaScript staged, PowerShell setup và Compose config được kiểm pass.
- Đã dừng đúng Java PID sau khi đối chiếu command line và creation time UTC;
  dừng đúng project dec03c, giữ volume. Guard cleanup ban đầu từ chối vì phép
  parse DateTime PowerShell mất timezone; đã đối chiếu UTC đúng trước khi dừng,
  không dừng nhầm tiến trình. Setup parent cũng đã trả exit code 0.
- Không tạo nhánh/commit/PR; vẫn feat/18-contract-workflow, HEAD e186612.
  Phần đạt không thay thế Google blocker hoặc các mismatch PHP ngoài phạm vi #18.
