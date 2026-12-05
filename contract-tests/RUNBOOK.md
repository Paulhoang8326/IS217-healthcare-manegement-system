# Issue #18 — vận hành và kiểm chứng

Phạm vi Người 3: khung, fixture, baseline và bằng chứng. Không sửa backend Java/PHP,
frontend hoặc `.github`. Collections đầy đủ thuộc #19/#20, CI thuộc #47.

## Chuẩn bị từ đầu

Cần Node >=22, npm, Git, tar, JDK 21, Docker Desktop Linux containers và repo Java
có commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`. Chạy trong `contract-tests/`
(ở draft hoặc sau khi đưa vào gốc repo). Không lấy credential từ Java example config.

```powershell
npm.cmd ci --ignore-scripts
node scripts/build-collection.mjs
node scripts/fixtures.mjs prepare
New-Item -ItemType Directory -Force .runtime | Out-Null
# Thay hai đường dẫn tuyệt đối bên dưới bằng đường dẫn trên máy:
git -C '<repo-java>' archive --format=tar --output='<contract-tests>/.runtime/java-baseline.tar' b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
node scripts/verify-schema.mjs
```

Setup có deadline readiness cho Oracle và HTTP; cài vendor vào volume riêng;
clean-build từ thư mục mới extract trực tiếp archive pin. Không dùng source/JAR cũ
mà chỉ tin nhãn commit. `-SkipBuild` của start-java chỉ dùng được khi build marker,
archive hash và JAR hash khớp. Capture kiểm thêm PID/hash của process đã khởi động.

Kiểm setup sạch bằng project mới, ví dụ
`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -Project healthcare-contract18-clean-<suffix> -RequireFresh`
(thay `<suffix>` bằng chữ thường/số chưa dùng).
Phải dừng project/PID test cũ trước vì các cổng cố định. Không dùng lại tên project
sạch đã tồn tại rồi gọi là volume mới. `-RequireFresh` từ chối nếu bất kỳ volume DB/vendor
nào đã tồn tại. Setup ghi tên/nhãn/thời gian tạo của ba volume qua Docker inspect trước/sau;
audit kiểm dữ liệu này và hash archive/JAR của cả ba capture Java, không dựa vào hậu tố
tên project. Setup dùng lại volume được ghi `reused`; evidence cũ thiếu inspection được
ghi `not-recorded`, không được tự xác nhận fresh. Lượt thực nằm tại evidence/fresh-setup.json.

## Kiểm chứng và capture

```powershell
node scripts/check-reset.mjs java
node scripts/check-reset.mjs local
node scripts/run.mjs java bootstrap
node scripts/run.mjs local bootstrap
node scripts/run.mjs java runtime-probes
node scripts/doctor-state.mjs java
node scripts/run.mjs local runtime-probes
node scripts/doctor-state.mjs local
node scripts/observations.mjs
node scripts/run.mjs java controlled-smoke
node scripts/run.mjs local controlled-smoke
node scripts/mail-smoke.mjs
node scripts/google-readiness.mjs
node scripts/compare.mjs bootstrap
node scripts/compare.mjs runtime-probes
node scripts/compare.mjs controlled-smoke
node scripts/test-report.mjs
node scripts/status.mjs
node scripts/final-audit.mjs
node scripts/export-evidence.mjs
node scripts/write-status.mjs
```

Mỗi command phải được đọc exit code. Run/compare trả 1 khi fail; Google readiness
trả 2 cho blocker, không phải pass. Các command phía sau vẫn có thể chạy để thu
đủ evidence, nhưng exit code cuối của cả shell không thay thế kết quả từng bước.
Smoke thay đổi account verify/invoice và ghi PDF test; seed lại trước vòng mới.
SePay chỉ là callback tổng hợp; SMTP chỉ loopback, không lưu nội dung thư/token.

Direct Newman từ gốc repo vẫn giữ giao diện issue:
`npx newman run contract-tests/collections/<module>.postman_collection.json -e contract-tests/env/<env>.json`.
Chạy file upload cần workingDir/file path đúng thư mục contract-tests; runner Node
đã cấu hình sẵn. Dùng runner để thu response-only report an toàn.

## Fixture và so sánh

- Schema riêng CONTRACT18/healthcare_contract18, cổng 15218/13318; app 18019/18018.
- Reset đọc lại mọi field khai báo, cả default DB còn lại; normalize FK/code bằng
  alias; so toàn bộ values qua hai lần seed và giữa Oracle/MySQL. BCrypt được
  verify bằng password fixture rồi thay bằng marker trong evidence.
- Probe cố ý tăng giá nhưng giữ nguyên số dòng phải bị reject, sau đó rollback.
- Text giải mã đúng charset, giữ raw bytes; UTF-8 lỗi bị reject. JSON number giữ
  decimal chính xác và provenance, không ép qua floating point để so.
- Null/missing/extra keys, nested lists, thứ tự, giá trị business, status, charset,
  CORS và độ chính xác phần lẻ giây không bị bỏ qua.
- Normalization whitelist nằm trong normalization.json. JWT phải HS256 đúng key,
  signature, claims, account alias, iat/exp/window/TTL; unknown claims vẫn được giữ.
  Projection an toàn diễn ra trước redact, không lưu signature/token. Giá trị
  không có whitelist vẫn so nguyên trạng; JWT bị che toàn bộ không thể làm parity pass.
- `timestampNow` kiểm calendar/window, giữ số chữ số lẻ và so thứ tự bằng số nguyên
  nano giây (đủ 1–9 chữ số); UUID v4/requestCode kiểm
  format và binding qua lần xuất hiện lặp; MR/PR code phải trỏ đúng owner alias.
  Hiện JWT có live login smoke; các loại volatility khác có regression tests,
  không tự claim đã chạy mọi response nghiệp vụ sử dụng chúng.

## Google và blocker

fixtures/google-cases.json là input của hai probe empty/malformed. Chúng chỉ chứng
minh negative paths. Valid Google OAuth cần web client ID/audience, dedicated test
account/consent, ID token chưa hết hạn và PII-safe capture policy; chưa được cấp.
Không thay verifier Java hoặc dùng JWT tự ký để giả Google hợp lệ. Cần cấu hình
backend đúng audience rồi mới chạy riêng valid-token smoke; không đưa token vào Git/chat.

## Bàn giao, artifact và dừng môi trường

### Tên fixture và evidence

- `fixtures/` chứa đầu vào tổng hợp. Trong `lab19/` và `service19/`,
  `original.pdf` là bản upload đầu tiên, `replacement.pdf` là bản ghi đè;
  `empty.pdf` và `not-pdf.bin` giữ vai trò kiểm tra file rỗng/sai định dạng.
- `<target>-<module>-fixture-verification.json` là báo cáo kiểm tra dữ liệu đã
  seed/readback, không phải dữ liệu đầu vào. Ví dụ:
  `java-scheduling-appointment-fixture-verification.json`.
- `<target>` luôn theo env: `java` = Java/Oracle, `local` = PHP/MySQL. Quy ước này
  áp dụng cho cả report và evidence, không đổi tên env hoặc metadata target.
- `reports/` là kết quả chạy cục bộ; `evidence/` là bản xuất đã kiểm tra để bàn giao.
  Đổi tên file không tạo một lượt chạy HTTP mới và không xác nhận parity mới.
- Hai file `lab-pdf.capture.postman_collection.json` và
  `service-pdf.capture.postman_collection.json` trong evidence giữ nguyên collection
  đã dùng để thu response lịch sử. Hash/thời gian/payload của capture giữ nguyên.
  Audit kiểm tra hash bản lưu, rồi chỉ cho phép hai đường dẫn upload
  `a.pdf` → `original.pdf`, `b.pdf` → `replacement.pdf` khác collection hiện tại;
  mọi thay đổi request/assertion khác đều cần capture mới. Sau replay mới, hash
  collection hiện tại phải khớp trực tiếp như trước.

evidence/STATUS.md ghi từng kết quả pass/fail/blocked. coverage.json phân biệt case
đã gửi request với nghiệm thu endpoint; danh sách chưa chạy vẫn thuộc #19/#20.
PHP thiếu endpoint hoặc khác contract được ghi mismatch, không sửa ngoài #18.

Chỉ source, env *.example.json, fixture tổng hợp, policy, docs và evidence đã scan
được đưa vào nhánh. Không copy node_modules, .runtime, env/java.json, env/local.json,
uploads hoặc raw logs. Ba tài liệu ENDPOINTS/API_SOURCE_MAP/QUIRKS là input #17
nguyên trạng từ commit c94ff13, không phải thay đổi hợp đồng do #18 tự đặt.

Dừng đúng PID trong .runtime/java.pid sau khi kiểm CommandLine là jar test của
thư mục này. Compose down dùng đúng project trong .runtime/setup-state.json,
`--profile java down --remove-orphans`, giữ volume. Không dừng Java/container khác.
