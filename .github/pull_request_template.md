<!-- Tiêu đề: feat(module): mô tả ngắn | fix(module): mô tả ngắn
PR tính năng/sửa lỗi: feat/* hoặc fix/* -> develop. PR bàn giao: develop -> main.
Dùng Refs #... cho PR vào develop; chỉ dùng Closes #... khi đủ tiêu chí đóng và PR vào main. -->

## 1. Issue liên quan
Refs #
<!-- Ví dụ: Refs #29. Ghi thêm issue phụ thuộc nếu có. -->

## 2. Nội dung thay đổi
<!-- Module, mục tiêu, các thay đổi chính và phần chưa làm. -->
- 
- 

## 3. Kiểm thử
<!-- Điền kết quả thực tế: pass/fail, số test nếu có, môi trường; N/A hoặc chưa chạy kèm lý do. -->

| Kiểm tra | Kết quả |
|---|---|
| `php artisan test` | |
| `vendor/bin/pint --test` | |
| `vendor/bin/phpstan analyse` | |
| Contract test Java/PHP (Newman) | |
| MySQL transaction/concurrency (nếu liên quan) | |

## 4. Checklist
<!-- Chỉ tick những mục đã xác minh. Mục không áp dụng ghi N/A và lý do bên dưới. -->
- [ ] PR đúng nhánh đích, đúng phạm vi issue; không sửa module của người khác ngoài thỏa thuận.
- [ ] Giữ API tương thích Java (route, quyền, status, DTO, validation, message); không tự đổi nghiệp vụ hoặc frontend.
- [ ] Tuân thủ kiến trúc module; giao tiếp liên module qua Service, không truy cập Repository chéo module.
- [ ] Có test cho happy path, lỗi và các trường hợp biên liên quan; migration/lock/version được kiểm tra nếu có thay đổi.
- [ ] Không commit secret, token hoặc dữ liệu bệnh nhân thật.
- [ ] Đã ghi QUIRK, dependency, breaking change và phần chưa xác minh (nếu có).

## 5. Lưu ý cho reviewer / Blockers
<!-- Ghi file cần chú ý, cấu hình/migration mới, cách test, dependency, ảnh/log hoặc link bằng chứng.
Phân biệt rõ PHP test pass và Java live parity; không tuyên bố parity nếu chưa chạy baseline thực. -->
- 
