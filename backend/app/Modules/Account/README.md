# Account API

Module quản lý tài khoản và hồ sơ nhân sự trong ứng dụng Laravel.

| Method | Endpoint | Quyền | Thành công |
| --- | --- | --- | --- |
| GET | /api/accounts | ADMIN, RECEPTIONIST | 200, phân trang |
| GET | /api/accounts/me | Đã đăng nhập | 200 |
| GET | /api/accounts/{id} | ADMIN | 200 |
| POST | /api/accounts | ADMIN | 201 |
| PUT | /api/accounts/{id} | ADMIN | 200 |
| DELETE | /api/accounts/{id} | ADMIN | 204 |

POST/PUT nhận `email`, `password`, `roleId`, `fullName`.
Email và role bắt buộc. POST cần password hợp lệ; BCrypt giới hạn 72 byte UTF-8.
Tên hồ sơ nhân sự có giới hạn lưu trữ 200 byte UTF-8. Lỗi ràng buộc lưu trữ trả 400
và rollback toàn bộ thao tác. PUT cập nhật email/role; password và tên hồ sơ được
quản lý riêng. Đổi role giữ nguyên hồ sơ hiện có.

POST tự tạo hồ sơ cho DOCTOR, RECEPTIONIST, PHARMACIST, TECHNICIAN, ACCOUNTANT và
ADMIN. DOCTOR/PHARMACIST nhận license tạm `PENDING-{accountId}`.
PATIENT và các role khác chỉ tạo account. Thông tin phản hồi gồm
`accountId`, `email`, `roleId`, `roleName`, `isActive`, `fullName`, `actorId`.
Khi không tìm được hồ sơ được hỗ trợ, `actorId` là null và tên hiển thị là
`Chưa cập nhật`.

DELETE vô hiệu hóa account cùng hồ sơ Doctor/Patient liên kết.
Danh sách, chi tiết và `/me` chỉ trả account đang hoạt động.

Chạy từ thư mục `backend/` với PHP 8.4, Composer dependencies và MySQL 8.0.
PHPUnit dùng database riêng `healthcare_test`; không chạy test DB và test HTTP đồng thời.

```sh
php artisan test app/Modules/Account/Tests
php vendor/bin/pint --test
php vendor/bin/phpstan analyse --no-progress --memory-limit=512M
```

Kiểm thử HTTP dùng collection `Tests/account.postman_collection.json`.
Cấu hình server và CLI cùng dùng `healthcare_test`, cùng `JWT_SECRET`, rồi migrate.
Không dùng database thật hoặc database chứa fixture khác.
Script chuẩn bị fixture chỉ xóa các account test có hậu tố `@issue30.contract.test`
và hồ sơ liên kết; nó từ chối chạy nếu còn account khác ngoài fixture nền.

Xuất environment ra thư mục tạm bên ngoài project vì file có chứa access token.
Đặt `ACCOUNT_API_BASE_URL` nếu server không chạy ở `http://127.0.0.1:8000`.

```sh
php app/Modules/Account/Tests/prepare-api-fixture.php > /tmp/account-api-environment.json
newman run app/Modules/Account/Tests/account.postman_collection.json -e /tmp/account-api-environment.json
```

Trên Windows, thay `/tmp/` bằng thư mục tạm phù hợp bên ngoài project.

