# Appointment refunds

Luồng bổ sung cho tiền SePay đã nhận nhưng chưa áp dụng vào lịch khám. Không sửa schema,
enum DB, payment cash hoặc nghiệp vụ MR/PR của Java. Dùng payment_transaction hiện có;
process_status vẫn PENDING cho khoản chờ hoàn/đã hoàn, tránh tính thành doanh thu SUCCESS.
Appointment đã hết hạn và booking của bệnh nhân khác không bị thay đổi khi hoàn tiền.

## API kế toán

Chỉ ADMIN và ACCOUNTANT được gọi hai endpoint sau; JWT vẫn được middleware hiện có kiểm tra.

| Method | URL | Kết quả |
| --- | --- | --- |
| POST | `/api/payment-records/transactions/{transactionId}/refund` | Lưu yêu cầu, đưa job vào queue; trả 202, hoặc 200 nếu đã REFUNDED |
| GET | `/api/payment-records/transactions/{transactionId}/refund` | Xem trạng thái đã lưu; không gọi ngân hàng trực tiếp |

POST nhận JSON object với note tùy chọn, tối đa 500 ký tự. Số tiền hoàn luôn là toàn bộ
transfer_amount của giao dịch gốc; không lấy số tiền, tài khoản nhận hoàn hoặc khóa chống trùng
từ client. Chỉ giao dịch appointment PENDING/PENDING_REFUND được tạo yêu cầu; giao dịch SUCCESS,
cash, MR/PR hoặc pending Java cũ thiếu metadata không được tự động hoàn bằng API này.

Response có transactionId, appointmentId, processingStatus, reason và refund. Metadata refund
lưu trong raw_data, gồm amount/currency, idempotencyKey, UUID giao dịch v2, refund_id SePay,
providerStatus, người yêu cầu, note, mốc thời gian, attempts và lastError. Lease chỉ dùng nội bộ,
không trả qua API. API hóa đơn chỉ bổ sung tóm tắt refund status/amount/completedAt, không trả
khóa chống trùng hoặc ghi chú kế toán cho người xem hóa đơn.

## Queue và trạng thái

1. Webhook lưu tiền PENDING và xác định lịch hết hạn như AppointmentService hiện tại.
2. Nếu bật automatic, backend lưu refund request sau khi bước xác định lịch đã commit.
   Nếu tắt automatic, kế toán tạo request qua POST. Request commit trước khi đưa RefundJob vào queue.
3. Job khóa bản ghi để nhận lease, rồi đóng transaction DB trước mọi HTTP request.
4. Tra cứu SePay API v2 bằng reference_number và UUID tài khoản ngân hàng. Chỉ một giao dịch
   khớp reference, tài khoản, loại tiền vào và số tiền mới được dùng. Không lấy ID số trong webhook
   làm UUID giao dịch v2. Lookup thiếu tạm thời được thử lại; lookup mơ hồ/sai thông tin cần đối soát.
5. Lưu UUID v2 trước khi POST refund. Mỗi khoản có một idempotencyKey đã lưu; timeout, lỗi 5xx,
   retry job hoặc lỗi lưu DB sau khi tiền đã hoàn đều dùng lại khóa và số tiền ban đầu.
6. Có refund_id thì job GET trạng thái lệnh cũ thay vì tạo lệnh mới. HTTP 200/status=success
   chưa đủ để coi đã hoàn: chỉ data.status=succeeded, đúng refund_id/transaction_id/amount/VND
   mới chuyển processingStatus sang REFUNDED. Pending tiếp tục polling.
7. Failed/rejected, phản hồi sai dữ liệu hoặc lỗi nghiệp vụ 4xx giữ PENDING_REFUND và ghi lastError;
   không tự sinh khóa mới. Những khoản này cần nhân viên đối soát, không tự chi thêm tiền.

Lease và khóa chống trùng bảo vệ khi job bị giao trùng hoặc hai worker cùng nhận việc. Scheduler
`payments:dispatch-pending-refunds` chạy mỗi phút, lấy lại các yêu cầu đến hạn khi enqueue thất bại,
worker chết, hết lượt retry hoặc job thất lạc. Nó cũng khôi phục khoảng trống giữa commit webhook
và tạo request khi automatic bật. Scheduler không cấp lại key và không gửi lại lệnh đã terminal.

## Cấu hình và kiểm thử mock

Refunds mặc định tắt (`SEPAY_REFUND_ENABLED` và `SEPAY_REFUND_AUTOMATIC` đều false).
Không sửa .env hiện có, không bật chuyển tiền thật trong bản thay đổi này.

| Biến | Ý nghĩa |
| --- | --- |
| SEPAY_REFUND_ENABLED | Cho phép API/job xử lý hoàn tiền |
| SEPAY_REFUND_AUTOMATIC | Tạo yêu cầu tự động sau webhook tiền không áp dụng được |
| SEPAY_REFUND_API_BASE_URL | Mặc định https://userapi.sepay.vn/v2 |
| SEPAY_REFUND_API_TOKEN | API token, khác webhook secret |
| SEPAY_REFUND_BANK_ACCOUNT_ID | UUID tài khoản ngân hàng của SePay API v2 |
| SEPAY_REFUND_QUEUE_CONNECTION | Mặc định database; phải là database/redis/sqs/beanstalkd |

Queue hoàn tiền tên refunds, timeout 45 giây, lease ít nhất 60 giây. Cấu hình retry_after của
queue cần lớn hơn timeout; database queue mặc định hiện có là 90 giây. Dùng bảng jobs/failed_jobs
Laravel đã có hoặc Redis, không thêm migration. Không chấp nhận sync/deferred/background/null
vì webhook phải trả ACK mà không chờ gọi ngân hàng. Worker và scheduler cần chạy khi triển khai thật.

Test AppointmentRefundTest chỉ dùng https://sepay.test, Http::fake và Http::preventStrayRequests.
Đa số ca dùng Queue::fake; riêng một ca đưa job vào bảng jobs có sẵn rồi chạy queue:work --once
để kiểm tra serialize/worker với SePay vẫn được mock. Không dùng credential thật. Bộ test bao gồm pending/succeeded, timeout, lỗi DB
sau remote success, enqueue thất bại, worker trùng, scheduler recovery, sai số tiền/tài khoản/UUID,
phân quyền, replay sau REFUNDED và giữ booking thay thế/doanh thu không đổi.

Trong backend với database healthcare_test riêng:

```sh
php vendor/bin/phpunit --do-not-cache-result app/Modules/Payment/Tests/AppointmentRefundTest.php
```

Kiểm chứng ngày 2026-12-15: 124 test hồi quy / 1035 assertion đạt, cộng test database queue
1 test / 13 assertion đạt (125 test / 1048 assertion tổng cộng). PHPStan không lỗi; Pint đạt
24 file PHP đã sửa/thêm. Hai PHPUnit notice của test mock Appointment/Scheduling có sẵn vẫn còn;
không có error/failure. MySQL kiểm thử là healthcare_test tạm, không dùng DB ứng dụng.

Chưa chạy test thanh toán thật. Kích hoạt thật là bước riêng, cần xác nhận ngân hàng/tài khoản
đã được nhà cung cấp bật chức năng hoàn tiền. Theo tài liệu hiện tại, SePay chỉ hỗ trợ hoàn tiền
cho VietinBank doanh nghiệp đã được mở tính năng.

Nguồn đối chiếu: [tạo hoàn theo giao dịch](https://developer.sepay.vn/vi/sepay-api/v2/hoan-tien/hoan-tien-giao-dich),
[tra cứu hoàn tiền](https://developer.sepay.vn/vi/sepay-api/v2/hoan-tien/chi-tiet),
[khóa chống trùng và đối soát](https://developer.sepay.vn/vi/sepay-api/v2/hoan-tien/chong-trung-va-doi-soat),
[UUID giao dịch v2](https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach).
