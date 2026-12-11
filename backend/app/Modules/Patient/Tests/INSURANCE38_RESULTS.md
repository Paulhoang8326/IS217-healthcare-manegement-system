# Kiểm chứng 4 endpoint PatientInsurance — issue #38

> Đây là báo cáo lượt đầu. Kết quả mới nhất và bản sửa các mismatch nằm tại [INSURANCE38_FOLLOWUP_RESULTS.md](INSURANCE38_FOLLOWUP_RESULTS.md).

Ngày chạy: 11/12/2026. Không commit, push hoặc tạo PR.

Đã sửa lỗi mất độ chính xác `coveragePercent`. Bộ test PHP đạt, nhưng **chưa đạt full HTTP parity với Java**: còn 2 khác biệt status/body do xử lý lỗi DB chung, cùng khác biệt header hạ tầng.

## Baseline và môi trường

- Issue: https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/38
- Java commit: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.
- Archive SHA-256: `2bb44011357461ed6950c3054afd9de8aff62e6495fa353f29166ed6903692af`.
- JAR SHA-256: `ecb95073a50636844ccc32cbf06f1ef3abe5b0cfc498390946c2e37e000becf6`.
- Đã kiểm commit trong git archive, digest archive và digest JAR với build-provenance hiện có. Dùng lại JAR đã build từ archive pin; không clean-build lại Java trong lượt này, không sửa nguồn Java.
- Java/JDK 21 chạy thực tại loopback 18048; Oracle XE 21c dùng schema tạm `INSURANCE38_*`, Flyway baseline tự migrate.
- PHP chạy từ image `healthcare-auth-check:local`, Laravel trong checkout hiện tại; MySQL 8 thật, isolation READ COMMITTED. PHPUnit dùng `healthcare_test`, HTTP contract dùng `healthcare_contract38`; cả hai thuộc container MySQL tạm riêng, không dùng DB ứng dụng.
- Vendor được mount chỉ đọc; cache/storage nằm trong tmpfs. Không chạy test đồng thời trên cùng database.
- Fixture chung: 6 bệnh nhân, 5 bảo hiểm ban đầu và 7 account theo 7 role. Account admin tự bootstrap của Java nằm ngoài fixture, không dùng trong request và không đưa vào phép so sánh account fixture.

## Kết quả

| Kiểm tra | Kết quả cuối |
| --- | --- |
| PHPUnit `PatientInsuranceTest.php` | **38 passed, 335 assertions** |
| Pint `--test app/Modules/Patient` | **PASS, 8 file PHP** |
| PHPStan theo cấu hình toàn bộ `app/` | **PASS, no errors** |
| Newman Java baseline | **144 request; 144 status đúng kỳ vọng baseline** |
| Newman PHP | **144 request; 142 status đúng, 2 khác baseline** |
| So sánh status + format + toàn bộ body | **142/144 khớp** |
| 10 request POST/PUT số thập phân chính xác | **10/10 khớp sau sửa** |
| So sánh meaningful response headers | **144/144 còn khác header** |
| So sánh trạng thái DB sau collection | **Khớp: 15 insurance, 6 patient, 7 account fixture** |

Collection dùng cùng request, fixture và token claim cho hai target. So sánh giữ null/missing, trường DTO, thứ tự list, lỗi text và số JSON bằng parser thập phân lossless có sẵn của contract-tests. Chỉ chuẩn hóa ID bảo hiểm phát sinh sang alias theo ca tạo tương ứng; không bỏ khác biệt status, body hay header. ID sequence thực có thể lệch do các insert bị rollback.

Lượt đầu có lỗi bộ thu khi Java trả text với header JSON; bộ thu đã sửa để giữ nguyên header và text thực tế. Một tiến trình Newman lượt cuối bị dừng sau khi đã lưu đủ 144 response Java; target PHP được reset fixture và chạy riêng đủ 144 request. Báo cáo cuối lấy hai capture đầy đủ này. Không ghi nhận lượt bị dừng là pass.

## Phạm vi đã kiểm tra

- GET: bệnh nhân thiếu 404 đúng message; có bệnh nhân nhưng chưa có bảo hiểm trả `[]`; lấy được bảo hiểm của bệnh nhân inactive; lọc đúng patient, không thêm lọc status hay sort.
- POST: 201/DTO đủ 7 field; bệnh nhân tồn tại và active; trùng số 409; thứ tự kiểm tra lỗi đúng Java; status thiếu/null mặc định ACTIVE; ACTIVE thứ hai 400; cho phép expiryDate quá khứ.
- PUT: 200/DTO; thiếu bảo hiểm 404; trùng số loại chính record đang sửa; kiểm tra ACTIVE theo patient cũ khi chuyển từ trạng thái khác; `patientId` vẫn bắt buộc nhưng không chuyển liên kết, kể cả ID gửi lên không tồn tại hoặc trỏ tới bệnh nhân inactive; status thiếu/null giữ nguyên; bảo hiểm đang ACTIVE không tự kiểm tra lại ACTIVE khác.
- DELETE: chỉ ADMIN; xóa cứng; 204 không body; gọi lại trả 404; xóa bảo hiểm ACTIVE được phép và có thể tạo ACTIVE mới sau đó.
- Ma trận thiếu token/token sai và 7 role cho cả 4 endpoint; role không hợp lệ bị 403, không thêm quyền.
- Body thiếu, JSON hỏng, array/object/sai kiểu, ngày sai, Long vượt giới hạn; constraint map đúng message, coverage 0/100 và ngoài khoảng; không tự thêm Size, enum hay Future validation.
- Status lowercase, có khoảng trắng, rỗng, không thuộc CHECK đi qua logic String gốc và lỗi DB; không trim/uppercase.
- Chuỗi insuranceNum giữ khoảng trắng, phân biệt hoa/thường; field ngoài DTO bị bỏ qua.
- Rollback sau lỗi DB; thêm test gây lỗi sau SQL insert/update/delete để kiểm tra rollback transaction trên MySQL thật. Final DB readback xác minh bệnh nhân/account không đổi, không chuyển liên kết và record đã xóa không còn.
- Baseline Insurance không có `@Lock` hay `@Version`: không thêm khóa và không tuyên bố bảo đảm duy nhất ACTIVE khi có request đồng thời. Test rollback không phải bằng chứng cạnh tranh.

## Lỗi module đã sửa

`coveragePercent = "12.34567890123456789"`:

- Java POST trả JSON number `12.34567890123456789`.
- PHP trước sửa trả `12.345678901234567` do ép sang `float`.
- Resource hiện giữ decimal dạng chuỗi nội bộ, serializer riêng của DTO xuất JSON numeric literal được kiểm tra cú pháp, không qua float. Controller dùng serializer cho POST/PUT/GET. Các chuỗi khác vẫn được JSON-escape; null được giữ nguyên.
- Response POST/PUT giữ giá trị in-memory như Java; GET đọc lại giá trị đã làm tròn theo cột DECIMAL(5,2). Không đổi model/migration/shared.
- Có test cho nhiều chữ số, dấu `+`, số 0 đầu, phần nguyên bỏ trống, exponent, dấu chấm cuối và chuỗi insuranceNum chứa nội dung giống key JSON.

Nguồn của comment `QUIRK-NEW` trong `PatientInsuranceResponse.php`: baseline `mapper/PatientInsuranceMapper.java:29,39` và `service/impl/PatientInsuranceServiceImpl.java:63,85` map BigDecimal của entity trực tiếp sang response trước commit/round-trip DB.

## Khác biệt còn lại và owner

### Số bảo hiểm dài 101 ký tự — 2 ca POST/PUT

- Java thực tế: **500**, text bắt đầu `An unexpected error occurred: could not execute statement [ORA-12899: value too large for column ...`.
- PHP: **400**, `Request violates database constraints. Please check unique fields, enum values and data types`.
- Cả hai rollback và không thay đổi dữ liệu. Java DTO không có `@Size`; không thêm validation max=100 để che khác biệt này.
- Đây là sai khác giữa baseline chạy thực và quy tắc tổng quát “DB constraints=400” trong issue. Kỳ vọng collection cuối được đặt theo Java quan sát được (500), không sửa thành 400 cho khớp PHP.
- Nguồn: Java `exception/GlobalExceptionHandler.java:35,72`, PHP `App/Shared/Exceptions/ExceptionRenderer.php`. Cần Người 1 phụ trách shared handler thống nhất với owner DB/port về cách giữ hành vi Oracle này. Chưa sửa ngoài module vì issue #38 giới hạn phạm vi file.

### Header HTTP — hạ tầng chung

- Request không có Origin: PHP thêm `Access-Control-Allow-Origin: *`, Java không có header đó; vì thế cả 144 cặp có khác biệt header.
- Lỗi auth: Java dùng `text/plain;charset=ISO-8859-1`, PHP dùng UTF-8.
- Với `Accept: application/json`, nhiều lỗi business/parse/DB của Java trả text nhưng header `application/json`; PHP handler chung đặt `text/plain;charset=UTF-8`.
- Owner: Người 1, middleware CORS/JWT và exception renderer. Không sửa controller để bắt lại lỗi chung, không bỏ header khi so sánh. **Không tuyên bố full HTTP parity.**

## Lệnh và bằng chứng

Chạy ở root repo; các container sau chỉ thuộc lượt test này:

```powershell
docker exec issue38-php php artisan test app/Modules/Patient/Tests/PatientInsuranceTest.php --compact --no-ansi --cache-directory=/tmp/insurance38-cache --log-junit=/tmp/insurance38.junit.xml
docker exec issue38-php php vendor/bin/pint --test app/Modules/Patient
docker exec issue38-php php -d memory_limit=1G vendor/bin/phpstan analyse --no-progress --error-format=table
node .drafts/issue38/contract.cjs php
node .drafts/issue38/compare.cjs
node .drafts/issue38/state.cjs
```

PHPUnit/Pint/PHPStan và state readback trả 0. Newman PHP và comparator trả 1 vì các mismatch được giữ nguyên. Java capture đủ 144 request nằm trong `contract/java.json`; không dùng exit của tiến trình Newman bị dừng để xác nhận target Java pass, mà kiểm từng expected status và đủ số response trong comparator.

Bằng chứng trong `.drafts/issue38/` (git-ignored, giữ tại máy): `context.json`, `fixture.json`, `phpunit.log`, `phpunit.junit.xml`, `pint.log`, `phpstan.log`, `contract-initial/`, `contract/insurance.postman_collection.json`, `contract/java.json`, `contract/php.json`, `contract/report.json`, `contract/java-state.json`, `contract/php-state.json`, `contract/state-report.json`. Collection chỉ chứa biến token, không lưu token đăng nhập hoặc credential ứng dụng. Script setup/reset/seed/compare/state cũng giữ tại đây để tái hiện.

Môi trường tạm được dọn sau khi thu bằng chứng; kết quả cleanup lưu `.drafts/issue38/cleanup.json`. Không sửa Java/frontend/shared/config/model/migration/khung contract-tests. Thay đổi nghiệp vụ lần kiểm chứng này nằm ở controller/resource Patient và thêm test hồi quy.
