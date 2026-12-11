# GET /api/doctors — issue #31

Báo cáo lượt hoàn thiện GET list ban đầu trên module Staff đã merge ở `5cf0e1a` (PR #68).
Phạm vi lượt đó chỉ `backend/app/Modules/Staff/`; không commit/push/PR. Kết quả cuối cho
7 endpoint và phần sửa Shared 401 tiếp theo xem [DOCTOR_API.md](DOCTOR_API.md).

## Hợp đồng đã đối chiếu

Nguồn: [issue #31](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/31),
Java commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`:

- `controller/DoctorController.java:33–37`: GET, ADMIN/RECEPTIONIST, HTTP 200, `Page<DoctorResponse>`.
- `service/impl/DoctorServiceImpl.java:34–38`: `findAll(pageable)`, không lọc inactive, read-only.
- `mapper/DoctorMapper.java:14–41`: giữ null, thông tin tài khoản/chuyên khoa, ưu tiên tên chuyên khoa
  khi có liên kết; không kích hoạt lại doctor khi đọc list.
- `entity/Doctor.java:74–75`, `dto/response/DoctorResponse.java:48`,
  `contract-tests/evidence/runtime-findings.json`: `active` là boolean; `experience` là string.

Giữ `SpringPage` mặc định page=0, size=20, giới hạn size=2000, sort lặp, phân trang tại SQL.
Không thêm filter, validation body, transaction ghi hoặc thay đổi DTO/model.

## Thay đổi

- Controller khai báo đúng `hasAnyAuthority`, `ROLE_ADMIN`, `ROLE_RECEPTIONIST` sau khi bind Pageable.
- `StaffPage` chỉ bật resolver mới cho Doctor: thuộc tính Java dạng dotted/underscore/camelCase và chữ đầu viết hoa;
  giữ JOIN, null order và ignorecase. Khớp lỗi property traversal, gợi ý tên thuộc tính và offset overflow.
- `QUIRK-NEW` tại `StaffPage::propertyPath`: `active` là bean property từ `Doctor.isActive()` nhưng
  không phải persistent attribute để JPA sort. Java baseline thực tế trả 500
  `Could not resolve attribute 'active' of 'com.healthcare.backend.entity.Doctor'`,
  kể cả `sort=specialty.active`. Không đổi sang sort `isActive` hoặc lỗi 400.
- `DoctorListApiTest`: role matrix, JWT, page rỗng/mặc định/trang cuối/ngoài phạm vi,
  DTO đầy đủ/null/date/string/boolean, inactive doctor/account/specialty, query ngoài hợp đồng,
  sort lặp/quan hệ/hoa thường/null và lỗi query.

## Môi trường và kết quả

Kiểm tra ngày 2026-12-10, PHP 8.4.28, MySQL 8.0, Java 21.0.9, Oracle XE 21c,
Node 24 và Newman 6.2.3. MySQL dùng database `healthcare_test` riêng trong container tạm;
Oracle dùng schema riêng `STAFF31_LIST_20261210`. Không dùng SQLite/mock thay integration.

JAR Java đã đối chiếu SHA-256 với provenance của clean build đúng commit baseline:
`ecb95073a50636844ccc32cbf06f1ef3abe5b0cfc498390946c2e37e000becf6`.

| Kiểm tra | Lệnh trong backend | Kết quả |
|---|---|---|
| PHPUnit endpoint | `DoctorListApiTest`, trong lượt chạy toàn backend cuối | PASS, 20 tests, 148 assertions |
| PHPUnit toàn bộ Staff | Trong lượt chạy toàn backend cuối | PASS, 39 tests |
| PHPUnit toàn backend | `php artisan test --compact --do-not-cache-result --log-junit=/tmp/issue31/full-junit.xml` | PASS, 962 tests, 6.415 assertions, 493,37 giây |
| Pint toàn backend | `php vendor/bin/pint --test` | PASS, 455 file PHP |
| PHPStan toàn backend | `php vendor/bin/phpstan analyse --no-progress --memory-limit=1G` | PASS, 0 errors |
| Newman Java | Collection trong thư mục này | 72 requests, 191 assertions, 0 failures |
| Newman PHP | Cùng collection và cùng fixture/ID | 72 requests, 191 assertions, 0 failures |
| So sánh nghiêm ngặt | status + Content-Type + toàn bộ body | 70/72 khớp; 2 khác biệt Shared bên dưới |

Hai lượt PHPUnit thăm dò đầu bị chạy chồng trên database test và đã bị loại khỏi kết quả nghiệm thu.
Các lượt nghiệm thu chạy tuần tự. PHPStan và lượt PHPUnit toàn backend đầu tiên hết bộ nhớ ở
giới hạn 128 MB (PHPUnit dừng tại test Excel của Scheduling); chạy lại với runtime 1 GB.
HTTP server test cần `APP_MAINTENANCE_DRIVER=file`, locale `en` và các biến môi trường theo README;
không sửa config ứng dụng để khắc phục cấu hình test thiếu biến.

### Khác biệt Shared ở lượt kiểm tra ban đầu

**Cập nhật 2026-12-10:** charset và byte của phản hồi 401 đã được sửa trong Shared JwtFilter
theo yêu cầu xử lý tiếp. Kết quả mới cho cả 7 endpoint ở [DOCTOR_API.md](DOCTOR_API.md).
Các số liệu và hai mismatch dưới đây là evidence lịch sử của lượt GET list ban đầu.

`missing JWT` và `invalid JWT` cùng trả đúng 401 và message trên Java/PHP, nhưng charset khác nhau:

| Nguồn | Content-Type |
|---|---|
| Java SecurityConfig/JWT entry point | `text/plain;charset=ISO-8859-1` |
| PHP `app/Shared/Http/Middleware/JwtFilter.php:75` | `text/plain;charset=UTF-8` |

Đây là hành vi middleware Shared trước controller. Theo phạm vi issue #31, bàn giao Người 1 phụ trách
Shared; không sửa ngoài module, không normalize header hoặc thay expected để che mismatch.
Không tuyên bố parity tuyệt đối khi 2 khác biệt này còn tồn tại.

## Chạy lại Newman

`doctor-list.fixture.json` chứa bốn doctor tổng hợp: đủ trạng thái active/inactive, chuyên khoa
inactive/null, dữ liệu Unicode, null và ngày. Nạp cùng fixture **với cùng ID** vào hai database test,
khởi động Java đúng baseline và PHP trên loopback. Collection đòi hỏi list có đúng bốn doctor.
Không nạp fixture vào database có dữ liệu cần giữ. Runner chỉ gửi GET, không reset/seed database.

Cài dependency theo `contract-tests/package-lock.json` nếu chưa có, rồi chạy từ gốc repo:

```powershell
$env:DOCTOR_LIST_JAVA_URL = 'http://127.0.0.1:18032'
$env:DOCTOR_LIST_PHP_URL = 'http://127.0.0.1:18033'
$env:DOCTOR_LIST_JWT_SECRET = '<secret của cả hai server test>'
node backend/app/Modules/Staff/Tests/run-doctor-list-contract.cjs
```

Runner lưu snapshot Java/PHP và report vào thư mục tạm, in đường dẫn ra stdout; có thể đặt
`DOCTOR_LIST_REPORT_DIR` để chọn nơi lưu. Report không chứa token hay request Authorization.
Exit code 1 khi assertion/transport thất bại hoặc có bất kỳ mismatch. Ở lượt ban đầu, hai charset
mismatch đã ghi nhận cũng giữ exit code 1. Có thể import collection trực tiếp vào Postman/Newman và
cung cấp `baseUrl`, `token_ADMIN`, `token_RECEPTIONIST`, cùng token các role trong collection.
