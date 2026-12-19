# Issue #18 — contract framework

**Hướng dẫn hiện hành: [RUNBOOK.md](RUNBOOK.md). Kết quả mới nhất: [evidence/STATUS.md](evidence/STATUS.md).**
Nghiệm thu 15 API Scheduling/Appointment và cạnh tranh MySQL #14:
[hướng dẫn](ISSUE14.md), [kết quả thực](evidence/issue14/STATUS.md).
Lượt 2026-12-03 sửa charset, billing, full DB readback, auth guard, nested response,
Google negative fixtures, volatile policies và source/JAR binding. Workflow log ghi cả lỗi setup đã gặp;
không dùng số pass của lượt cũ để thay kết quả mới.

Owner: Người 3 (`iamjudynguyen`). Chỉ khung Newman, fixture, baseline và bàn giao.
Collections đầy đủ 49/145 endpoint thuộc #19/#20; cấu hình CI thuộc Người 1/#47.
Không coi PHPUnit hoặc test harness nội bộ là bằng chứng Java parity.

## Môi trường và dữ liệu

- Node >=22 (lossless JSON reviver), npm; Docker Desktop Linux containers.
- Java 21, Maven wrapper trong Java baseline. Oracle XE 21.3, schema CONTRACT18;
  MySQL 8, database healthcare_contract18, isolation READ COMMITTED.
- Java commit được pin trong baseline.json; schema Flyway qua V32 (31 migration).
- Cổng loopback: MySQL 13318, Oracle 15218, PHP 18018, Java 18019.
- Credential tổng hợp được sinh trong .runtime, env thật bị gitignore. Không dùng
  credential từ application.yml.example của Java. Mọi seed/reset chỉ dùng hai schema test cố định.
- Compose tự tìm backend của workspace từ vị trí draft, mount source read-only;
  vendor test nằm trong Docker volume riêng để tránh unzip timeout trên Windows.

## Chạy từ thư mục contract-tests của draft

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build:collection
npm.cmd run prepare:fixtures
docker compose --env-file .runtime/compose.env -f compose.yml --profile java up -d mysql oracle
docker compose --env-file .runtime/compose.env -f compose.yml build php
docker compose --env-file .runtime/compose.env -f compose.yml run --rm --no-deps php composer install --no-interaction --prefer-dist --no-scripts
```

Đợi Oracle healthy rồi chạy `node scripts/oracle-user.mjs`. Cần archive baseline
đúng commit trong `.runtime/java-baseline.tar` và source được extract vào `.runtime/java`.
Khi chuẩn bị mới: dùng `git -C <repo-java> archive --format=tar --output=<đường-dẫn-archive> <commit-trong-baseline.json>`
rồi `tar -xf <archive> -C .runtime/java`. Không checkout hoặc chỉnh repo Java gốc.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-java.ps1
docker compose --env-file .runtime/compose.env -f compose.yml up -d php
docker compose --env-file .runtime/compose.env -f compose.yml exec -T php php artisan migrate --force --no-interaction
node scripts/check-reset.mjs java
node scripts/check-reset.mjs local
node scripts/run.mjs java bootstrap
node scripts/run.mjs local bootstrap
node scripts/compare.mjs bootstrap
node scripts/run.mjs java runtime-probes
node scripts/run.mjs local runtime-probes
node scripts/doctor-state.mjs java
node scripts/doctor-state.mjs local
node scripts/observations.mjs
```

Run bootstrap/probes trước controlled-smoke. Smoke kích hoạt account verify tổng hợp,
ghi PDF test và xác nhận invoice online test; seed lại trước lần smoke tiếp theo.

```powershell
node scripts/run.mjs java controlled-smoke
node scripts/run.mjs local controlled-smoke
node scripts/compare.mjs controlled-smoke
node scripts/mail-smoke.mjs
node scripts/status.mjs
node scripts/export-evidence.mjs
npm.cmd test
```

Newman trực tiếp vẫn dùng được với cùng collection/env:
`npx newman run collections/bootstrap.postman_collection.json -e env/java.json`.
Từ gốc repo sau khi khôi phục draft, giữ dạng yêu cầu của issue:
`npx newman run contract-tests/collections/<module>.postman_collection.json -e contract-tests/env/<env>.json`.
Runner Node được ưu tiên để tạo report không chứa request headers/token.

## Kiểm tra snapshot trên GitHub Actions

Workflow `Backend contract snapshots` chạy khi push hoặc pull request thay đổi
`contract-tests/**`, kể cả khi không có thay đổi backend. Workflow chạy Newman
trên Laravel/MySQL và so khớp `bootstrap`, `runtime-probes` và `controlled-smoke`
với các snapshot Java đã ghim. Lỗi readiness hoặc mismatch làm job fail.

Mở artifact `backend-contract-summaries` trên trang Actions để xem số ca, kết quả
khớp và baseline trong `contract-snapshots.json`. `framework-tests.json` ghi kết quả
test khung ở cùng lượt chạy. Đối chiếu trực tiếp Java/Oracle dùng các lệnh trong [RUNBOOK.md](RUNBOOK.md).

## Capture và so sánh

- Report có source live-http, thời gian UTC, commit, archive hash, fixture hash,
  alias ID, danh sách case, status, headers có ý nghĩa và body.
- JSON number lưu dạng decimal chính xác, có number provenance để phân biệt
  number với string/object; không chuyển qua floating point để so sánh.
- Chỉ normalize theo whitelist: numeric ID, ID trong tên PDF, JWT đã verify,
  now timestamp có kiểm thứ tự, UUID/requestCode có kiểm format/binding.
  Null, extra/missing keys, array order, giá trị nghiệp vụ, status, kiểu dữ liệu,
  fractional seconds và CORS credentials vẫn được so nguyên trạng.
- JWT có whitelist được verify HS256/signature/claims/account alias/iat/exp/TTL/nbf
  rồi mới chuyển thành semantic projection không chứa token. Unknown claims vẫn được so.
  JWT không có whitelist bị redact và report bị chặn làm parity evidence; encoded
  copy của secret trong text cũng bị loại bỏ. Không so hai token đã che như bằng nhau.
- PDF giữ nguyên bytes/base64/hash, HTML/text giữ nội dung. Không tạo snapshot giả.
- Endpoint PHP chưa port phải ghi pending/mismatch theo response thực, không sửa backend
  của người khác hoặc thay expected Java để làm PHP pass.

## Bàn giao và giới hạn

`evidence/STATUS.md` ghi kết quả thực, mismatch và phần chưa chạy. `reports/` là output
cục bộ; chỉ đưa report đã kiểm secret/PII vào evidence. Dữ liệu đều tổng hợp @contract18.test.
Không có mail thật, OAuth thật hay chuyển tiền thật. Google OAuth và nhà cung cấp
mail/SePay vẫn cần môi trường tích hợp, credential test và smoke được cấp riêng
trước khi ghi provider verified. Callback tổng hợp chỉ chứng minh HTTP/service integration.

Người 3/#19 và Người 4/#20 dùng lại env, alias, fixture; không tự thêm normalization
cho trường nghiệp vụ. Người 1/#47 tích hợp các command và exit code vào CI sau khi bàn giao.

Đóng môi trường: `docker compose --env-file .runtime/compose.env -f compose.yml --profile java down --remove-orphans`
(giữ volume). Dừng đúng PID trong .runtime/java.pid sau khi kiểm CommandLine là jar baseline
của draft. Không dừng tiến trình Java khác, không dùng `down -v` trên project dùng dữ liệu cần giữ.
