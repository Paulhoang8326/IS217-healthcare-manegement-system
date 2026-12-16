# IS217-healthcare-manegement-system

## Cấu trúc

- `backend/`: Laravel API, module trong `app/Modules/`, hạ tầng trong `app/Shared/`.
- `frontend/`: React + Vite + TypeScript frontend (Tailwind CSS, Axios, React Router).
- `contract-tests/`: collection Newman, fixture tổng hợp và bằng chứng HTTP Java đã pin.
- `deploy/`: mẫu cấu hình Nginx (`deploy/nginx/healthcare.conf`) và hướng dẫn triển khai production (`deploy/README.md`).

## Chạy backend

Cần PHP 8.4, Composer 2 và Docker Compose. Bật các extension mbstring, intl, curl,
xml, dom, gd, zip, fileinfo, pdo_mysql.

Trong `backend/`:

```sh
composer install
cp .env.example .env
```

Điền `.env` trên máy: `APP_NAME=Healthcare`, `APP_ENV=local`, `APP_URL=http://localhost:8000`,
`APP_LOCALE=en`, `APP_FALLBACK_LOCALE=en`, `LOG_CHANNEL=stack`, `LOG_STACK=single`,
`DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_DATABASE=healthcare`,
`DB_USERNAME=healthcare`, cùng `DB_PASSWORD` và `MYSQL_ROOT_PASSWORD` tự chọn.
Đặt `CACHE_STORE=file`, `SESSION_DRIVER=file`, `QUEUE_CONNECTION=sync`, `MAIL_MAILER=log`.
Các biến JWT, SePay, Google và mail chỉ điền bằng cấu hình của môi trường mình.
Đặt `APP_MAINTENANCE_DRIVER=file`, `FILESYSTEM_DISK=local`, `BROADCAST_CONNECTION=null`
và cho phép tiến trình PHP ghi vào `storage/`, `bootstrap/cache/`. Với queue `sync`, không cần worker riêng.
Tạo `JWT_SECRET` ngẫu nhiên riêng cho máy local, khác `APP_KEY`. Đặt cả
`JWT_ACCESS_TOKEN_EXPIRATION_MS` và `JWT_VERIFICATION_TOKEN_EXPIRATION_MS` theo mili giây
(ví dụ `3600000` cho môi trường test). Để trống thời hạn sẽ làm bước phát token thất bại.
Không đưa secret, file môi trường hoặc log chứa liên kết xác minh vào Git.

```sh
php artisan key:generate
cd ..
docker compose --env-file backend/.env up -d --build
```

`docker-compose.yml` nằm ở gốc repo và lấy biến từ `backend/.env`, nên mọi lệnh `docker compose`
chạy ở gốc repo đều cần `--env-file backend/.env`. Compose chạy cả MySQL và server Laravel
(service `backend`, cổng 8000). Mã nguồn `backend/` được mount vào container nên sửa code có hiệu lực
ngay; lần đầu container tự chạy `composer install`. Xem log bằng
`docker compose --env-file backend/.env logs -f backend`. Muốn chạy server trên máy thay vì container thì
chạy `docker compose --env-file backend/.env up -d mysql` rồi `php artisan serve --port=8000` trong `backend/`.

Schema, model, enum và seeder nghiệp vụ đã có. Sau khi MySQL sẵn sàng, chạy
`php artisan migrate --seed` trong `backend/` (hoặc qua `docker compose --env-file backend/.env exec backend`).
`migrate:fresh --seed` chỉ dùng khi chủ động muốn xóa và tạo lại dữ liệu.

Kiểm tra server bằng `GET http://localhost:8000/up`. `GET /api/health` trả
`{"status":"ok"}` khi có access token hợp lệ; thiếu token trả 401 như các API được bảo vệ khác.

Sau khi seed, `DemoAccountSeeder` tạo tài khoản `<role>.demo@healthcare.test` cho
`admin`, `doctor`, `patient`, `receptionist`, `technician`, `pharmacist` và `accountant`.
Nhận mật khẩu demo qua kênh riêng của nhóm. Đặt `VITE_API_URL=http://localhost:8000` trong `frontend/.env`.
Frontend đã có tiền tố `/api` trong các service. Đăng nhập qua `POST /api/auth/login` và gửi
`Authorization: Bearer <access-token>` cho API bảo vệ.
`JavaCors` xử lý preflight trước JWT và trả lại origin. Chạy scheduler riêng theo mục bên dưới.
Trên `develop`, cấu hình múi giờ mặc định của ứng dụng là `Asia/Ho_Chi_Minh` và MySQL session dùng `+07:00`.
Giữ `APP_TIMEZONE` và `DB_TIMEZONE` tương ứng khi đặt giá trị riêng. Google OAuth và gửi mail thật cần
cấu hình môi trường riêng. Có thể bắt đầu tích hợp frontend bằng tài khoản demo và mail log.

### Database test

Test chạy trên MySQL, database `healthcare_test`, dùng chung `DB_HOST`, `DB_PORT`,
`DB_USERNAME`, `DB_PASSWORD` trong `.env`. `phpunit.xml` ép `DB_CONNECTION` và `DB_DATABASE`
nên test không bao giờ chạm vào database `healthcare` của bản chạy thật.
Các test integration có thể tạo lại và xóa bảng trong `healthcare_test`; không lưu dữ liệu cần giữ tại đó
và không chạy nhiều lượt test đồng thời trên cùng database test.

`docker compose up` tự tạo `healthcare_test` và cấp quyền cho `DB_USERNAME` bằng script
`docker/mysql-init/01-create-test-database.sh` (ở gốc repo). Script này chỉ chạy khi volume `mysql_data`
còn mới. Máy đã có volume thì tạo thủ công, chạy ở gốc repo:

```sh
docker compose --env-file backend/.env exec mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "CREATE DATABASE IF NOT EXISTS healthcare_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL PRIVILEGES ON healthcare_test.* TO \"$MYSQL_USER\"@\"%\"; FLUSH PRIVILEGES;"'
```

Kết nối `mysql` luôn đặt `READ COMMITTED` (`isolation_level` trong `config/database.php`),
không phụ thuộc cấu hình server.

## Chạy frontend

Cần Node.js 20 trở lên và backend Laravel chạy ở `http://localhost:8000`.

```sh
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Mở `http://localhost:5173` trên trình duyệt. Biến `VITE_API_URL` trong `frontend/.env` mặc định trỏ tới `http://localhost:8000`.

## Kiểm tra

```sh
vendor/bin/pint --test
vendor/bin/phpstan analyse
php artisan test
```

PowerShell có thể dùng `php vendor/bin/pint --test` và `php vendor/bin/phpstan analyse`.
Workflow Backend chạy khi `backend/**` hoặc workflow đó thay đổi. Chạy riêng hạ tầng bằng
`php artisan test --testsuite=Shared`, các module bằng `php artisan test --testsuite=Modules`.
Test MySQL kiểm tra lock wait timeout, deadlock và rollback qua các kết nối độc lập.
Test concurrency Appointment chạy các tiến trình PHP riêng trên MySQL.

### Contract regression với snapshot Java

Workflow **Backend contract snapshots** chạy khi backend, `contract-tests/`, hoặc code CI contract
thay đổi. Laravel dùng MySQL 8 `READ COMMITTED` và fixture tổng hợp trong `healthcare_contract18`.
PHPUnit và HTTP concurrency dùng `healthcare_test` ở workflow Backend riêng.

Newman chạy `bootstrap`, `runtime-probes` và `controlled-smoke` với môi trường `local` riêng.
Runner kiểm tra commit Java, phiên bản fixture và hash collection trước khi đối chiếu trạng thái HTTP,
header và body bằng policy đã có. Readiness, lỗi Newman hoặc sai lệch snapshot đều làm workflow thất bại.
GitHub hiển thị kết quả Pint, PHPStan, PHP và HTTP concurrency theo từng bước ở workflow Backend.
Artifact contract chỉ chứa tóm tắt framework, provenance, số lượng và mã case. Env, response body,
request headers, server log và dữ liệu runtime được giữ trong môi trường test.

Để chạy lại ba collection snapshot trên Windows, mở PowerShell với Node 22 và Docker Compose,
rồi chạy từ gốc repo. Cổng `13318` và `18018` cần trống. Nếu một lệnh setup thất bại,
dừng tại lệnh đó và đọc lỗi trước khi tiếp tục.

```powershell
cd contract-tests
npm.cmd ci --ignore-scripts
node scripts/fixtures.mjs prepare
New-Item -ItemType Directory -Force ../backend/vendor | Out-Null
$compose = @('-p', 'healthcare-contract18-clean-ci-local', '--env-file', '.runtime/compose.env')
docker compose @compose up -d --wait --wait-timeout 120 mysql
docker compose @compose build php
docker compose @compose run --rm --no-deps php composer install --no-interaction --prefer-dist --no-progress --no-scripts
docker compose @compose run --rm --no-deps php php artisan migrate --force --no-interaction
node scripts/fixtures.mjs seed local
docker compose @compose up -d php
node scripts/readiness.mjs local
node ../.github/scripts/check-contract-snapshots.mjs reports/contract-snapshots-ci.json
```

`docker compose @compose down` dừng project test. Thêm `--volumes` khi cần tạo lại volume test
của project này. Chạy đối chiếu trực tiếp với Java/Oracle và các collection theo module bằng
quy trình riêng. Các collection #19 dùng fixture chuyên biệt, trong đó Scheduling, Appointment
và Revenue có mốc ngày ràng buộc với capture. Với [#20](contract-tests/evidence/issue20/),
sau khi dựng cả hai server theo runbook, chạy trong `contract-tests/` cho mỗi module
(`rbac`, `facility`, `catalog`, `pharmacy`, `auth`, `account`, `staff`, `patient`, `payment`).
Chạy `node scripts/fixtures.mjs seed <target>` ngay trước `node scripts/run.mjs <target> <module>`,
lần lượt với `java` và `local`. Seed thay dữ liệu schema contract riêng. Runner kiểm tra nguồn JAR
ngay cả với target `local`. Chạy `node scripts/test-report.mjs` trên cây sạch trước khi tạo lại collection theo ngày.
[Runbook Java/Oracle](contract-tests/RUNBOOK.md) · [Bằng chứng snapshot](contract-tests/evidence/STATUS.md)

### Tranh chấp Appointment qua HTTP

Runner `backend/app/Modules/Appointment/Tests/http-concurrency.php` gửi HTTP song song và quan sát
`SHOW FULL PROCESSLIST` trước khi nhả khóa MySQL. Mỗi lượt kiểm tra: tranh suất cuối, cùng bệnh nhân
đặt hai lịch, webhook trùng transaction ID và webhook đã hết hạn cạnh tranh với scheduler thật.
Runner không sửa code app, không tạo lại schema và chỉ xóa fixture thuộc chính lượt chạy.

Điều kiện: CLI và HTTP server cùng dùng MySQL `healthcare_test`, cùng user MySQL, JWT secret và
SePay secret; database không có appointment trước khi chạy. Không chạy chung với bộ test khác.
Server cần ít nhất hai worker, ví dụ Nginx/PHP-FPM, hoặc hai server độc lập qua tùy chọn
`--secondary-base-url`. Runner kiểm tra note ngẫu nhiên của fixture qua API đọc trên từng origin
trước khi gửi bất kỳ HTTP request ghi dữ liệu nào; sai server hoặc thiếu actor đồng thời sẽ fail.
URL chỉ nhận origin loopback, số lượt từ 1 đến 20, mặc định 3. Đây là kiểm tra PHP/MySQL,
chưa phải kết quả so sánh với Java server.

Trên Windows có thể chạy hai PHP server trong cùng container Linux. Từ gốc repo, với dependency
và `.env` đã cấu hình theo phần Chạy backend và Database test:

```sh
docker compose --env-file backend/.env up -d mysql
docker compose --env-file backend/.env run -d --rm --no-deps --name healthcare-http-check -p 127.0.0.1:18080:8000 -p 127.0.0.1:18081:8001 -e APP_ENV=testing -e DB_CONNECTION=mysql -e DB_DATABASE=healthcare_test -e DB_URL= -e CACHE_STORE=file -e PHP_CLI_SERVER_WORKERS=1 backend php artisan serve --no-reload --host=0.0.0.0 --port=8000
docker exec -d healthcare-http-check php artisan serve --no-reload --host=0.0.0.0 --port=8001
```

Sau khi hai server sẵn sàng:

```sh
docker exec healthcare-http-check php artisan config:clear
docker exec healthcare-http-check php artisan route:clear
docker exec healthcare-http-check php artisan migrate --force
docker exec healthcare-http-check php app/Modules/Appointment/Tests/http-concurrency.php --base-url=http://127.0.0.1:8000 --secondary-base-url=http://127.0.0.1:8001 --iterations=3
docker stop healthcare-http-check
```

Hai cổng PHP CLI độc lập giúp mỗi actor có tiến trình xử lý riêng.
Nếu đã dùng `config:cache` cho workspace, cần bỏ cache cũ trước khi tạo server test để các biến
môi trường test có hiệu lực. Kết quả JSON ra stdout chứa số lượt, số tình huống pass và số lock barrier
quan sát được; lỗi trả exit code 1.
Workflow Backend chạy runner 3 lượt trên hai server PHP độc lập sau bộ PHPUnit, với database CI
`healthcare_test` được tạo lại riêng cho bước HTTP.

## Nghiệm thu backend #48

Các luồng đã kiểm chứng trong [PR #85](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/pull/85)
có thể dùng cho frontend UAT. [Checklist #48](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/48#issuecomment-7728068245)
ghi lượt chạy trên `2a1def1` với PHP/MySQL cô lập và snapshot Java `b5c002b`. Trong 14 suite #19/#20,
Newman đạt 3.103/3.103 assertions và 168/168 DB checks. So strict ghi 75/630 khác biệt ở #19 và
155/285 ở #20. Lượt cuối còn 0 khác biệt sau khi áp dụng đúng phạm vi đã duyệt trong
[`acceptance48-scope.json`](contract-tests/acceptance48-scope.json). Xem issue #48 cho kết quả mới nhất
về thanh toán muộn và trạng thái nghiệm thu provider thật.

Bảng dưới lưu bằng chứng của lượt trước trên `86b070c`, nền `develop@a856066`.
Đã cài sạch từ Git archive với PHP 8.4.27, Composer 2, MySQL 8.0.46 READ COMMITTED và Node 24.11.1.
Đã chạy migration và seed trên DB test riêng. Docker Compose qua kiểm tra cấu hình.

| Kiểm tra | Kết quả |
|---|---|
| [Backend CI](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/actions/runs/49391120612) | Composer validate/install, Pint và PHPStan pass. PHPUnit 1.166 pass, 7.866 assertions. HTTP concurrency 12/12, 74 checks, 12 lần quan sát khóa. |
| [Contract CI](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/actions/runs/49391120675) | Framework 92/92. Snapshot Java 55/55, 144 assertions. |
| HTTP liên module | 24 request từ lịch, đặt khám, thu tiền, check-in đến MR, Lab/Service, thanh toán và hoàn tất. Đơn thuốc PAID, xuất kho FEFO, xuất viện trả giường, tổng báo cáo khớp 3 giao dịch. |
| Phân quyền | 12 probe Spring MockMvc và PHP cho POST roles/specialties khớp 401/400/403. Java dùng controller, JWT, security và validation gốc, giả lập repository và service. Doctor trả boolean `active` theo capture Staff. |
| Tính toàn vẹn | Đã rà soát cập nhật có điều kiện version và lifecycle của DoctorSchedule, Appointment, MedicalRecord. Không thấy import Controller/Repository/Request/Resource chéo module. Suite bao gồm walk-in, bảo hiểm, 7 role, BCrypt, webhook offline, expiry, rollback và cấp phát trùng. |

Đối chiếu `php artisan route:list --path=api --json` với [inventory và issue từng API](contract-tests/ENDPOINTS.md)
và mã Java cho **35 controller, 194/194 cặp method/path**. Chỉ có hai route hạ tầng
`/api/health`, `/v3/api-docs` ngoài danh sách. Mỗi API có case. Kết quả theo EP chỉ tính case gắn trực tiếp với EP đó.

| Phân loại | Số EP | Căn cứ |
|---|---:|---|
| Verified trong các case đã chạy | 46 | Khớp assertion và so sánh snapshot áp dụng cho các EP bên dưới. |
| Đã triển khai, chưa đủ bằng chứng parity | 127 | Các EP còn lại có khác biệt cần đối soát. |
| Thiếu implementation | 0 | Không thiếu handler theo inventory. |
| Chờ môi trường hoặc capture tương ứng | 21 | Google thật EP-077, fixture theo ngày EP-146–160 và EP-194, hash collection PDF EP-174/175/183/184 đổi sau đổi tên file upload. |

Các EP verified theo số trong inventory gồm 005–010, 012, 015, 021, 026, 031, 035, 056–060,
066–067, 073–076, 078–080, 085, 093, 100, 107, 114, 121, 127, 134, 139, 163, 168, 171, 173, 176, 178, 187–191.

### Giới hạn đối soát

Để chạy lại 5 suite #19 và 9 suite #20 trong nghiệm thu #48, khởi động Laravel với MySQL test
`healthcare_contract18` ở `127.0.0.1:13318` và server ở `127.0.0.1:18018` như phần kiểm tra
snapshot. Dùng UTC cho ứng dụng và MySQL session của môi trường replay để khớp capture đã pin.
Khởi đầu với schema test vừa migrate, trước bước `node scripts/fixtures.mjs seed local` của quy trình snapshot.
Từ `contract-tests/`, chạy `node scripts/replay-acceptance48.mjs`. Script kiểm tra hash fixture,
collection, trạng thái HTTP và các assertion hiện có. Kết quả ở `reports/acceptance48.json`
giữ riêng `strict`, `approved`, `rejected` và `remaining`. Phạm vi duyệt nằm trong
`acceptance48-scope.json` theo suite, case và field. Kết quả này đối chiếu PHP live với HTTP Java
đã lưu và đọc lại DB test. Các finding #14 dùng báo cáo riêng.

Để chạy riêng Catalog #20 trên schema test vừa migrate, dùng `node scripts/replay-acceptance48.mjs catalog`.
Runner seed hai lần trước lượt Catalog để tái lập thứ tự cấp ID của fixture Java. Sáu alias Catalog
phải khớp capture trước khi gửi request. HTTP vẫn dùng collection và so sánh hiện có, ghi báo cáo
riêng ở `reports/acceptance48-catalog.json`.

Lượt Newman local dùng fixture tổng hợp, seed riêng từng suite. Đã dùng bản sao tạm của runner cho PHP
để ghi rõ không chạy Java live, giữ nguyên collection, expected và kiểm tra danh tính fixture.
Không dùng kết quả đó làm chứng nhận Java live. [Java #19](contract-tests/evidence/issue19-completion/FINAL_REVIEW19.md)
và [Java #20](contract-tests/evidence/issue20/) là capture đã lưu. Oracle XE không khởi động được do giới hạn ổ đĩa.
Google dùng fixture, mail dùng cấu hình test, SePay dùng callback tổng hợp. Chưa thử nhà cung cấp thật.

- Newman #19 và #20 có 1.303 phản hồi, 0 lỗi transport, 4.399/4.405 assertions.
  #19 đạt 243/243 kiểm tra DB, 12/12 kiểm tra PDF và 34/34 đối chiếu báo cáo.
  Sáu assertion fail đều là diagnostic import Excel. Appointment đạt 583/583, Scheduling 348/354.
- #20 đạt 834/834 assertions, 285/285 status khớp. So thêm bằng `compareRuns` với `normalization.json`
  ghi 165/285 response khác, gồm ID sinh tự động, thời gian, thứ tự danh sách và text chứa ID.
  Số này phụ thuộc fixture. Không suy ra 165 lỗi nghiệp vụ, không tự bỏ qua các trường khác.
- #19 so strict với capture cùng hash cho MedicalRecord, các caller billing/workflow, Lab,
  Medical Service và Admission lần lượt có 16/111, 29/45, 7/147, 13/140 và 10/187 response khác.
  Cần rà lại precision, diagnostic, thứ tự item và danh sách. Không còn lệch `initialDiagnosis` trên 3 ca EP-164.
- [#14](contract-tests/evidence/issue14/STATUS.md) giữ kết quả strict 18/279 khác biệt của cặp capture đã pin.
  Chủ dự án duyệt đúng [18 ca và đường dẫn trường](contract-tests/evidence/issue14/findings.json).
  Sáu diagnostic chỉ được khác khi cùng 400, cùng CHECK `chk_schedule_capacity` và rollback đầy đủ.
  Mười hai ca thời gian động xét đến microsecond trong cửa sổ từng lượt chạy, giữ kiểm tra thứ tự.
  Mọi giá trị cố định, thời gian seed, header và field khác vẫn so strict. Không sửa production hay policy chung.
  Replay PHP mới vẫn gặp 6 CHECK. Đối chiếu riêng với capture cũ thấy 10 ca khác độ dài phần giây,
  trong đó `SA19-146-today-inclusive` còn lệch `scheduleDate` do khác ngày chạy. Cần capture chung ngày để kết luận lại.
- Giữ [sổ QUIRK](contract-tests/QUIRKS.md), gồm quyền ADMIN, NURSE, permission CRUD và ngoại lệ
  `Doctor schedule is full`. EP-164 trả chẩn đoán rỗng ngay sau update nhưng lưu NULL khi đọc lại.

## Phần Người 1 đã triển khai

- Hạ tầng: nạp module, JWT, principal, role middleware, exception renderer, BaseRequest,
  SpringPage, SpringParameters, JavaDate, ApiResponse, OptimisticLock và SePay.
- Scheduling: 6 endpoint `/api/doctor-schedules`, gồm import Excel qua PhpSpreadsheet.
  Xem [hành vi, quyền và các giới hạn import](backend/app/Modules/Scheduling/README.md).
- Appointment: 9 endpoint `/api/appointments`, gồm đặt lịch, walk-in, chuyển trạng thái,
  thanh toán thủ công và webhook SePay cho mã APT/DK.
  Xem [request/response, trạng thái, transaction và dependency MR/PR](backend/app/Modules/Appointment/README.md).

Các helper nằm trong `backend/app/Shared/`; code và test module nằm trong
`backend/app/Modules/Scheduling/` và `backend/app/Modules/Appointment/`.

Webhook Appointment chuyển mã MR/PR sang `App\Modules\Payment\Services\PaymentRecordService`.
Xem [kết quả HTTP và DB readback](contract-tests/evidence/issue14/STATUS.md).
Callback dùng fixture chỉ kiểm tra xử lý trong backend. Giao dịch SePay thật cần môi trường riêng.

### Scheduler reservation thanh toán

Command `appointments:expire-payment-reservations` được đăng ký mỗi phút với
`withoutOverlapping()`. Cấu hình cache store hợp lệ (ví dụ `CACHE_STORE=file` cho local), rồi chạy
trong `backend/`:

```sh
php artisan schedule:list
php artisan schedule:work
```

Muốn quét một lần, chạy `php artisan appointments:expire-payment-reservations`.
`schedule:work` phải tiếp tục chạy để lịch tự động được thực thi trên máy local.

## Deploy

Hệ thống triển khai trên VPS Ubuntu (Nginx phục vụ frontend SPA và chuyển tiếp `/api/`, `/up` tới Laravel qua PHP 8.4-FPM, MySQL 8.0, Certbot HTTPS) bằng GitHub Actions (`.github/workflows/deploy-backend.yml` và `.github/workflows/deploy-frontend.yml`).

- Hướng dẫn thiết lập VPS một lần, biến môi trường, seed lần đầu, cron scheduler, Google OAuth, SePay webhooks và cấu hình GitHub Environment `production`: [deploy/README.md](deploy/README.md)
- Cấu hình Nginx mẫu (SPA + Laravel API + chặn `/ws/`): [deploy/nginx/healthcare.conf](deploy/nginx/healthcare.conf)

## Commit

Dạng `<type>: <mô tả>`, type là `feat`, `fix`, `refactor`, `docs`, `test` hoặc `chore`.
Mô tả tối đa 5 từ tiếng Anh, chữ thường, bắt đầu bằng động từ, không dấu chấm cuối.
Ví dụ: `chore: initialize laravel backend`.
