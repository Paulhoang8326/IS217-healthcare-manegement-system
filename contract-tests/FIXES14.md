# Sửa tương thích Java/PHP cho #14

Lượt sửa thực hiện theo thứ tự Excel → amount/query message → CORS/header →
timestamp/lifecycle. Kết quả cuối và command/exit code nằm tại
[STATUS](evidence/issue14/STATUS.md), [checks-final.json](evidence/issue14/checks-final.json).
Bản HTTP/DB trước sửa được giữ riêng tại [issue14-before-fixes](evidence/issue14-before-fixes/STATUS.md).

## Excel

[DoctorScheduleService](../backend/app/Modules/Scheduling/Services/DoctorScheduleService.php)
nhận cả shared string và inline string khi parse ngày. File được nhận dạng trước
khi đọc và chỉ dùng reader XLS/XLSX: một file text giả XLSX từng được tự nhận thành
CSV một hàng, khiến vòng lặp bỏ header trả 201/0 dòng; nay trả 400 giống Java.
Workbook thật chỉ có header vẫn trả 201/0 dòng. ISO, dd/MM/yyyy, SMART month-end,
numeric date và rollback capacity=0 vẫn theo Java; không tăng capacity để tạo
nhánh import success không tồn tại trong baseline.

Regression mới dùng workbook thật với C2 kiểu inline string, kiểm tra đã tới CHECK
và DB không còn schedule sau rollback. Test file hỏng giữ exact message Java.

## Amount và query message

[AppointmentService](../backend/app/Modules/Appointment/Services/AppointmentService.php)
giữ so sánh BigDecimal, chỉ bỏ scale dư khi ghép expected amount vào thông báo
theo giá trị Oracle đã capture (`150000`, không phải `150000.00`). Không dùng float.
[SpringParameters](../backend/app/Shared/Http/Requests/SpringParameters.php) bổ sung
annotation `@RequestParam` còn thiếu trong chuỗi conversion LocalDate/enum.
Không đổi HTTP 500 của nhánh query parse thành 400 hoặc thêm validation mới.

## CORS và auth header

[JavaCors](../backend/app/Shared/Http/Middleware/JavaCors.php) thay middleware CORS
mặc định, khớp SecurityConfig/DefaultCorsProcessor của baseline:

- No-Origin/same-origin không nhận Allow-Origin; vẫn có ba Vary header của Spring.
- Cross-origin được echo đúng Origin, hỗ trợ credentials như Java.
- Preflight xử lý trước JWT, trả 200 với allowed methods/headers, không tự thêm
  max-age hoặc Content-Type. Method không được phép trả 403 `Invalid CORS request`.
- [JwtFilter](../backend/app/Shared/Http/Middleware/JwtFilter.php) dùng charset
  ISO-8859-1 cho authentication entry point như servlet; lỗi controller vẫn UTF-8.

[cors.json](evidence/issue14/cors.json) chứa năm cặp HTTP Java/PHP thực, không token:
no-Origin, same-origin, cross-origin auth error, preflight và rejected preflight.

## Timestamp và lifecycle

[JavaDate](../backend/app/Shared/Support/JavaDate.php) giữ microsecond, bỏ số 0 cuối
như Jackson, không làm tròn ngày hoặc đổi timezone. Appointment, DoctorSchedule,
PaymentRecord và PaymentTransaction dùng dateFormat có `.u` để không mất precision
khi Eloquent ghi DB.

Check-in/start/cancel dựng response từ snapshot trước flush như Java `save()` rồi
map DTO trước `@PreUpdate`. Bản ghi thật vẫn chạy lifecycle, commit updatedAt mới
và tăng optimistic version. Regression kiểm response và GET/DB sau commit riêng;
không đặt updatedAt thành null toàn cục, không thay lock order hoặc version check.

Regression liên quan phát hiện PaymentRecordMapper đã tự nối fraction để bù helper
cũ. Mapper nay delegate JavaDate một lần; giữ nguyên test Payment và xác nhận không
còn timestamp dạng `.123456.123456`. Đây là sửa tương thích formatter dùng chung,
không mở rộng nghiệp vụ Payment.

## Hai điểm còn cần quyết định hợp đồng

1. **Raw diagnostic Oracle/MySQL.** Sáu ca import đều trả 400, chặn capacity=0 và
   rollback đúng. Body Java chứa ORA-02290, schema Oracle, Hibernate SQL và URL tài
   liệu Oracle; body PHP chứa SQLSTATE 3819, schema MySQL và SQL của Eloquent.
   Chúng không thể giống nguyên byte một cách tự nhiên. Không tạo thông báo giả
   Oracle hoặc hardcode schema CONTRACT18 vào PHP. Owner #11/contract cần chọn
   contract lỗi nghiệp vụ ổn định hoặc một ngoại lệ portability được chấp nhận;
   expected và normalization hiện vẫn giữ nguyên nên sáu assertion còn fail.
2. **Độ dài fraction của timestamp sinh mới.** Java DTO trước refresh có thể giữ
   bảy chữ số trên host này; DateTime/MySQL giữ sáu. Đồng thời Jackson bỏ trailing
   zeros nên hai lượt chạy cùng JAR cũng có thể trả năm/sáu/bảy chữ số ở các thời
   điểm khác nhau. [Diagnostic](evidence/issue14/timestamp-width-diagnostic.json)
   gắn hai capture Java thật với cùng collection và JAR hash. Comparator hiện so
   cả `fractionDigits` của các now field nên vẫn ghi strict mismatch. Không thêm
   chữ số giả hoặc đổi policy để làm xanh báo cáo. Cần chốt precision và phép so
   sánh của **các now field đã whitelist**; dữ liệu datetime fixture vẫn so exact.

Các lỗi runner trong lượt sửa cũng được ghi riêng: regression trước đó xóa schema
healthcare_test nên lần concurrency đầu chưa chạy được; suite nay xác minh database
thật bằng SELECT DATABASE() rồi migrate:fresh đúng schema test một lần. Log cũ
`concurrency-schema-attempt.txt` được giữ cùng kết quả chạy lại đủ 33 case. Lỗi
formatter Payment trước khi sửa được giữ trong `payment-formatter-attempt.txt`.
Không dùng những lượt lỗi này làm bằng chứng pass.

Không thay Java/frontend/CI, fixture business expected hoặc normalization. Không
commit/push/PR và chưa đóng issue. MySQL của lượt sửa dùng tmpfs; vẫn là MySQL 8 thật
với READ-COMMITTED. Oracle volume/JAR được tái dùng sau khi xác minh hash; HTTP,
job, regression và concurrency được thực thi mới. Stress và nghiệm thu toàn #48
vẫn là phạm vi riêng.
