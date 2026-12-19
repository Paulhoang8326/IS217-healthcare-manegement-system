# Hướng dẫn triển khai Production (VPS Ubuntu)

Tài liệu này mô tả các bước thiết lập một lần trên VPS Ubuntu (Nginx, PHP 8.4-FPM, MySQL 8.0, Certbot) và cấu hình GitHub Actions cho backend (Laravel), frontend (React + Vite) và booking agent (Node, thư mục `ai-service/`).

Thay các placeholder sau bằng giá trị thực tế khi thao tác trên server:
- `<DOMAIN>`: tên miền production (ví dụ `healthcare.example.com`)
- `<DEPLOY_PATH>`: thư mục gốc triển khai trên VPS (ví dụ `/srv/healthcare`)
- `<DEPLOY_USER>`: tài khoản SSH dùng để deploy (ví dụ `hmsdeploy`)
- `<DB_DATABASE>`, `<DB_USERNAME>`, `<DB_PASSWORD>`: thông tin database MySQL production

Không đưa secret, mật khẩu, IP thật hay private key vào repository.

---

## 1. Cài đặt runtime trên VPS

```sh
sudo apt-get update
sudo apt-get install -y software-properties-common ca-certificates curl unzip git nginx mysql-server certbot python3-certbot-nginx
sudo add-apt-repository -y ppa:ondrej/php
sudo apt-get update
sudo apt-get install -y php8.4-cli php8.4-fpm php8.4-mysql php8.4-mbstring php8.4-intl php8.4-curl php8.4-xml php8.4-gd php8.4-zip php8.4-opcache
sudo systemctl enable --now mysql php8.4-fpm nginx
```

Cài Composer 2 tại `/usr/local/bin/composer` theo hướng dẫn chính thức tại https://getcomposer.org/download/ và kiểm tra:

```sh
php8.4 -v
php8.4 /usr/local/bin/composer --version
```

Cấu hình giới hạn upload cho PHP 8.4-FPM khớp với `client_max_body_size 20m` của Nginx (phục vụ import Excel lịch bác sĩ):

```ini
# /etc/php/8.4/fpm/conf.d/99-healthcare.ini
upload_max_filesize = 20M
post_max_size = 20M
```

Sau khi tạo file trên, reload `php8.4-fpm`:

```sh
sudo systemctl reload php8.4-fpm
```

---

## 2. Cấu trúc thư mục và tài khoản deploy

Backend và frontend dùng chung `<DEPLOY_PATH>`:

```text
<DEPLOY_PATH>/
├── incoming/                     # Archive backend tạm khi deploy
├── releases/<release-id>/        # Các bản release backend
├── current -> releases/<id>      # Symlink backend đang chạy
├── shared/
│   ├── .env                      # Biến môi trường backend production
│   └── storage/                  # Storage dùng chung giữa các release
└── frontend/
    ├── incoming/                 # Archive frontend dist tạm khi deploy
    ├── releases/<release-id>/    # Các bản release frontend (dist)
    └── current -> releases/<id>  # Symlink frontend đang chạy
```

Booking agent nằm trong `<DEPLOY_PATH>/ai-service/`, xem mục 12.

Tạo tài khoản deploy và phân quyền:

```sh
sudo useradd --create-home --shell /bin/bash <DEPLOY_USER>
sudo usermod -aG www-data <DEPLOY_USER>

# Thư mục backend
sudo install -d -o <DEPLOY_USER> -g www-data -m 2750 \
  <DEPLOY_PATH> <DEPLOY_PATH>/releases <DEPLOY_PATH>/incoming <DEPLOY_PATH>/shared
sudo install -d -o <DEPLOY_USER> -g www-data -m 2770 \
  <DEPLOY_PATH>/shared/storage \
  <DEPLOY_PATH>/shared/storage/app \
  <DEPLOY_PATH>/shared/storage/app/private \
  <DEPLOY_PATH>/shared/storage/app/public \
  <DEPLOY_PATH>/shared/storage/framework \
  <DEPLOY_PATH>/shared/storage/framework/cache \
  <DEPLOY_PATH>/shared/storage/framework/cache/data \
  <DEPLOY_PATH>/shared/storage/framework/cache/locks \
  <DEPLOY_PATH>/shared/storage/framework/sessions \
  <DEPLOY_PATH>/shared/storage/framework/views \
  <DEPLOY_PATH>/shared/storage/logs

# Thư mục frontend
sudo install -d -o <DEPLOY_USER> -g www-data -m 2750 \
  <DEPLOY_PATH>/frontend <DEPLOY_PATH>/frontend/releases <DEPLOY_PATH>/frontend/incoming
```

Thêm public key SSH của workflow deploy vào `/home/<DEPLOY_USER>/.ssh/authorized_keys` (quyền `0700` cho `.ssh`, `0600` cho `authorized_keys`).

---

## 3. Quyền sudoers cho reload PHP-FPM

Tạo `/etc/sudoers.d/healthcare-deploy` bằng `sudo visudo -f /etc/sudoers.d/healthcare-deploy`:

```sudoers
<DEPLOY_USER> ALL=(root) NOPASSWD: /usr/bin/systemctl reload php8.4-fpm
```

---

## 4. Cấu hình MySQL 8 và phân quyền DB

Tạo `/etc/mysql/mysql.conf.d/healthcare.cnf`:

```ini
[mysqld]
transaction-isolation=READ-COMMITTED
character-set-server=utf8mb4
collation-server=utf8mb4_unicode_ci
```

Khởi động lại MySQL và tạo database + user riêng cho Laravel (không dùng `root`):

```sh
sudo systemctl restart mysql
sudo mysql <<'SQL'
CREATE DATABASE IF NOT EXISTS `<DB_DATABASE>`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS '<DB_USERNAME>'@'127.0.0.1'
  IDENTIFIED BY '<DB_PASSWORD>';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES, LOCK TABLES
  ON `<DB_DATABASE>`.* TO '<DB_USERNAME>'@'127.0.0.1';

FLUSH PRIVILEGES;
SQL
```

Nếu dùng `DB_HOST=localhost` qua socket thay vì `127.0.0.1`, tạo user với `'@'localhost'` tương ứng.

---

## 5. Cấu hình `<DEPLOY_PATH>/shared/.env`

Sao chép từ `backend/.env.example` sang `<DEPLOY_PATH>/shared/.env`, đặt quyền `0640` và owner `<DEPLOY_USER>:www-data`. Workflow không bao giờ ghi đè file này.

Các giá trị bắt buộc cho production:

```dotenv
APP_NAME=Healthcare
APP_ENV=production
APP_KEY=base64:<TAO_BANG_php8.4_artisan_key:generate_--show>
APP_DEBUG=false
APP_URL=https://<DOMAIN>
APP_LOCALE=en
APP_FALLBACK_LOCALE=en
APP_MAINTENANCE_DRIVER=file

LOG_CHANNEL=stack
LOG_STACK=single
LOG_LEVEL=warning

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=<DB_DATABASE>
DB_USERNAME=<DB_USERNAME>
DB_PASSWORD=<DB_PASSWORD>

CACHE_STORE=file
SESSION_DRIVER=file
QUEUE_CONNECTION=sync
FILESYSTEM_DISK=local
BROADCAST_CONNECTION=null

JWT_SECRET=<CHUOI_BI_MAT_DAI_NGAU_NHIEN>
JWT_ACCESS_TOKEN_EXPIRATION_MS=86400000
JWT_VERIFICATION_TOKEN_EXPIRATION_MS=86400000

SEPAY_WEBHOOK_SECRET=<SEPAY_WEBHOOK_SECRET>
SEPAY_ACCOUNT_NUMBER=<SEPAY_ACCOUNT_NUMBER>
APPOINTMENTS_PAYMENT_EXPIRY_SCAN_DELAY_MS=60000

GOOGLE_CLIENT_ID=<GOOGLE_OAUTH_CLIENT_ID>

MAIL_MAILER=smtp
MAIL_SCHEME=smtps
MAIL_HOST=<SMTP_HOST>
MAIL_PORT=465
MAIL_USERNAME=<SMTP_USER>
MAIL_PASSWORD=<SMTP_PASSWORD>
MAIL_FROM_ADDRESS=<NO_REPLY_EMAIL>
MAIL_FROM_NAME=Healthcare
```

Lưu ý quan trọng:
- **Timezone**: Mặc định là giờ Việt Nam: `APP_TIMEZONE=Asia/Ho_Chi_Minh` cho PHP và `DB_TIMEZONE=+07:00` cho phiên MySQL (dùng cho các cột `created_at` có giá trị mặc định). Nếu đổi thì phải đổi cả hai cho khớp nhau.
- **Google OAuth**: `GOOGLE_CLIENT_ID` trong `shared/.env` phải **trùng khớp hoàn toàn** với biến `VITE_GOOGLE_CLIENT_ID` trên GitHub. Trong Google Cloud Console (OAuth 2.0 Client ID), thêm `https://<DOMAIN>` vào **Authorized JavaScript origins**.
- **SePay Webhooks**: Cấu hình webhook SePay trỏ tới đúng 3 URL HTTPS sau (không cần JWT token, xác thực bằng `SEPAY_WEBHOOK_SECRET`):
  1. `https://<DOMAIN>/api/appointments/sepay/webhook`
  2. `https://<DOMAIN>/api/payment-records/medical-records/sepay/webhook`
  3. `https://<DOMAIN>/api/payment-records/prescriptions/sepay/webhook`
- **QUIRK trang xác thực email**: Trang HTML trả về sau khi xác thực email (`backend/app/Modules/Auth/Resources/VerificationEmailResponse.php`) hiện trỏ cứng nút đăng nhập về `http://161.35.109.58/login` (giữ nguyên hành vi từ bản Java gốc; `EmailService.php` cũng giữ fallback `http://161.35.109.58` khi nhận request từ `localhost`/`127.0.0.1`).

---

## 6. Seed dữ liệu lần đầu trên Production

Workflow deploy backend chỉ chạy `php8.4 artisan migrate --force`, **không** tự seed và **không** chạy `migrate:fresh`.

Sau lần deploy backend đầu tiên (khi bảng đã được migrate xong), chỉ chạy các seeder danh mục/khởi tạo cần thiết bằng cờ `--class` và `--force`:

```sh
cd <DEPLOY_PATH>/current
php8.4 artisan db:seed --class=RoleSeeder --force
php8.4 artisan db:seed --class=AdminAccountSeeder --force
# Tùy chọn nếu cần dữ liệu danh mục thuốc mẫu:
php8.4 artisan db:seed --class=MedicineSeeder --force
```

**Cảnh báo:** **KHÔNG** chạy `php8.4 artisan db:seed` không kèm `--class` trên production, vì `DatabaseSeeder` sẽ gọi `DemoAccountSeeder` và tạo 7 tài khoản demo (`*.demo@healthcare.test`) trong database production.

### Đặt mật khẩu đăng nhập cho tài khoản Admin đầu tiên

`AdminAccountSeeder` chèn `admin@gmail.com` với chuỗi `admin123` chưa mã hóa BCrypt (QUIRK giữ nguyên từ migration V2 của bản Java), nên tài khoản này không đăng nhập được ngay.

`AuthService::login()` xác thực mật khẩu qua `App\Modules\Auth\Services\PasswordEncoder::matches()`, chấp nhận chuẩn BCrypt (`$2a$`, `$2y$`, `$2b$`, cost 4–31) và đối chiếu bằng `password_verify()`, nên hash tạo bởi `Hash::make(...)` của Laravel (`$2y$...`) đăng nhập trực tiếp được.

Chạy lệnh sau trên VPS (thay `<MAT_KHAU_MANH>` bằng mật khẩu tự chọn, không ghi mật khẩu thật vào repo hay shell history nếu không cần thiết):

```sh
cd <DEPLOY_PATH>/current
php8.4 artisan tinker --execute='
$account = App\Models\Account::where("email", "admin@gmail.com")->firstOrFail();
$account->password_hash = Illuminate\Support\Facades\Hash::make("<MAT_KHAU_MANH>");
$account->is_active = 1;
$account->save();
'
```

---

## 7. Cron scheduler

Chạy `crontab -e` dưới tài khoản `<DEPLOY_USER>` và thêm dòng sau để chạy `appointments:expire-payment-reservations` mỗi phút:

```cron
* * * * * cd <DEPLOY_PATH>/current && /usr/bin/php8.4 artisan schedule:run >> <DEPLOY_PATH>/shared/storage/logs/scheduler.log 2>&1
```

Không chạy thêm `php8.4 artisan schedule:work` trên cùng VPS.

---

## 8. Cấu hình Nginx và HTTPS (Certbot)

1. Sao chép file mẫu `deploy/nginx/healthcare.conf` lên `/etc/nginx/sites-available/healthcare.conf`.
2. Thay toàn bộ `<DOMAIN>` và `<DEPLOY_PATH>` trong file bằng giá trị thật.
3. Kích hoạt site và kiểm tra cấu hình:

```sh
sudo ln -sf /etc/nginx/sites-available/healthcare.conf /etc/nginx/sites-enabled/healthcare.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

4. Cấp chứng chỉ TLS và tự động bật redirect HTTPS bằng Certbot (sau khi DNS `<DOMAIN>` đã trỏ về IP của VPS):

```sh
sudo certbot --nginx -d <DOMAIN>
sudo certbot renew --dry-run
```

---

## 9. Cấu hình GitHub Environment (`production`)

Vào **Settings -> Environments** của repository trên GitHub, tạo environment tên `production` (nên bật Required reviewers nếu muốn duyệt thủ công trước khi deploy).

### Secrets (Environment secrets)

| Tên | Mô tả |
|---|---|
| `DEPLOY_HOST` | Domain hoặc IPv4 của VPS (không có `https://` hay dấu cách) |
| `DEPLOY_PORT` | Cổng SSH (bỏ trống mặc định `22`) |
| `DEPLOY_USER` | Tài khoản SSH trên VPS (khớp `<DEPLOY_USER>`) |
| `DEPLOY_SSH_KEY` | Private key SSH không passphrase tương ứng với public key đã đặt trên VPS |
| `DEPLOY_KNOWN_HOSTS` | Dòng `known_hosts` của VPS đã được đối chiếu fingerprint |

### Variables (Environment variables)

| Tên | Mô tả |
|---|---|
| `DEPLOY_PATH` | Đường dẫn tuyệt đối trên VPS, ví dụ `/srv/healthcare` |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Client ID cho frontend build (phải trùng `GOOGLE_CLIENT_ID` trong `shared/.env`) |
| `VITE_SEPAY_BANK` | Mã ngân hàng theo VietQR của tài khoản `SEPAY_ACCOUNT_NUMBER`, dùng để hiện mã QR trong khung chat đặt lịch. Bỏ trống thì không hiện QR. Đổi giá trị phải build lại frontend |
| `DEPLOY_URL` | Không bắt buộc. URL gốc để kiểm tra sau deploy (`/up` cho backend, trang chủ cho frontend), ví dụ `https://<DOMAIN>`. Bỏ trống thì dùng `https://<DEPLOY_HOST>`, nên phải đặt biến này nếu `DEPLOY_HOST` là IP |

Lưu ý: Không khai báo `VITE_API_URL` trên GitHub. Bản build production tự gọi API cùng origin (`/api/...`) qua Nginx.

---

## 10. Cơ chế kích hoạt deploy và thứ tự merge

- `.github/workflows/deploy-backend.yml` chạy sau khi workflow `Backend` pass trên `push` vào `main` (có thay đổi trong `backend/`). Workflow chạy `migrate --force`, không tự seed và không chạy `migrate:fresh`; nếu lỗi sau khi bật maintenance mode thì giữ nguyên maintenance để kiểm tra thủ công và không tự rollback migration.
- `.github/workflows/deploy-frontend.yml` chạy sau khi workflow `Frontend` pass trên `push` vào `main` (có thay đổi trong `frontend/`).
- `.github/workflows/deploy-ai-service.yml` chạy sau khi workflow `AI service` pass trên `push` vào `main` (có thay đổi trong `ai-service/`). Cần làm xong mục 12 trước, nếu không workflow sẽ fail.
- **Quy tắc `workflow_run`**: File workflow deploy phải đã tồn tại trên nhánh mặc định (`main`) thì GitHub mới nhận sự kiện `workflow_run`. Việc chỉ mới đưa file workflow lên `main` trong lần merge đầu sẽ chưa tự kích hoạt `workflow_run` cho chính commit đó trừ khi workflow CI tương ứng chạy trên `main` khi file deploy đã có mặt trên default branch.
- Thứ tự merge khuyến nghị:
  1. Mở PR từ `feat/frontend` -> `develop`, chờ CI `Backend` và `Frontend` xanh rồi merge.
  2. Mở PR từ `develop` -> `main` để kích hoạt deploy tự động lên VPS (đảm bảo đã hoàn tất các bước 1–9 trên VPS và GitHub trước khi merge vào `main`).

---

## 11. Sao lưu và kiểm tra sau deploy

- Sao lưu database trước khi một lần deploy có migration chạy trên dữ liệu cần giữ. Workflow không tự sao lưu.
- `DEPLOY_KNOWN_HOSTS` chỉ lấy từ fingerprint đã đối chiếu qua kênh quản trị VPS; không dùng thẳng kết quả `ssh-keyscan` chưa kiểm tra.
- Release cũ (`releases/`, `frontend/releases/`) được giữ lại, chưa có chính sách tự xóa. Quay lại source cũ chỉ khi đã xác nhận tương thích với schema hiện tại.

Sau mỗi lần deploy, kiểm tra:

1. `GET https://<DOMAIN>/up` trả 200 và trang chủ SPA tải được.
2. `GET https://<DOMAIN>/api/health` với access token hợp lệ trả `{"status":"ok"}`.
3. `cd <DEPLOY_PATH>/current && php8.4 artisan schedule:list` có lệnh `appointments:expire-payment-reservations`.
4. Log Laravel (`<DEPLOY_PATH>/shared/storage/logs/`), log PHP-FPM và Nginx không có lỗi mới.
5. PHP-FPM ghi được vào storage: `sudo -u www-data test -w <DEPLOY_PATH>/shared/storage/logs && echo ok`.

---

## 12. Booking agent (`ai-service`)

Service Node phục vụ khung chat đặt lịch. Trình duyệt gọi `/api/assistant/...`, Nginx chuyển tới `127.0.0.1:3001`, service gọi LLM và gọi lại API Laravel. Làm các bước sau một lần trên VPS, **trước khi** merge `ai-service/` vào `main`.

1. Cài Node 22 (cần từ 22.13) và kiểm tra `/usr/bin/node`:

```sh
curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
sudo bash /tmp/nodesource_setup.sh
sudo apt-get install -y nodejs
/usr/bin/node -v
```

2. Tạo thư mục và file env:

```sh
sudo install -d -o <DEPLOY_USER> -g www-data -m 2750 \
  <DEPLOY_PATH>/ai-service <DEPLOY_PATH>/ai-service/releases \
  <DEPLOY_PATH>/ai-service/incoming <DEPLOY_PATH>/ai-service/shared
sudo install -o root -g root -m 0600 /dev/null <DEPLOY_PATH>/ai-service/shared/.env
sudo nano <DEPLOY_PATH>/ai-service/shared/.env
```

```dotenv
HMS_BASE_URL=https://<DOMAIN>
LLM_BASE_URL=<LLM_BASE_URL>
LLM_API_KEY=<LLM_API_KEY>
LLM_MODEL=<LLM_MODEL>
PORT=3001
```

- `HMS_BASE_URL` phải là URL HTTPS cuối cùng, vì service báo lỗi khi gặp redirect. Trên VPS, `curl -I https://<DOMAIN>/up` phải trả 200.
- Giữ `PORT=3001`, vì Nginx và workflow deploy dùng cố định cổng này.
- systemd đọc file env bằng quyền root, nên file để `0600` của root.

3. Sao chép `deploy/systemd/hms-booking-agent.service` lên `/etc/systemd/system/`, thay `<DEPLOY_PATH>` bằng giá trị thật, rồi bật service. Chưa cần start, lần deploy đầu tiên sẽ start:

```sh
sudo systemctl daemon-reload
sudo systemctl enable hms-booking-agent
```

4. Thêm dòng sau vào `/etc/sudoers.d/healthcare-deploy` bằng `sudo visudo -f /etc/sudoers.d/healthcare-deploy`:

```sudoers
<DEPLOY_USER> ALL=(root) NOPASSWD: /usr/bin/systemctl restart hms-booking-agent
```

5. Thêm khối `location ^~ /api/assistant/` trong `deploy/nginx/healthcare.conf` vào file đang chạy trên VPS, trong khối `server` có `listen 443`. Không chép đè cả file, vì sẽ mất phần TLS do Certbot thêm vào. Sau đó:

```sh
sudo nginx -t && sudo systemctl reload nginx
```

Sau khi đổi `ai-service/shared/.env`, chạy `sudo systemctl restart hms-booking-agent`. Xem log bằng `sudo journalctl -u hms-booking-agent -n 50`.
