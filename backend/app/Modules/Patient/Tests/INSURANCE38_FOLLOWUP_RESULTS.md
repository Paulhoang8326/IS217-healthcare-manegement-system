# Insurance #38 — sửa mismatch DB và header, kiểm chứng lại

Ngày 11/12/2026. Đã sửa và kiểm chứng với Java/Oracle chạy thực ở commit `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`. Không commit, push hoặc tạo PR.

## Kết quả cuối

| Kiểm tra | Kết quả |
| --- | --- |
| PHPUnit, cả 4 endpoint và hồi quy bổ sung | **44 passed, 409 assertions** |
| Pint | **PASS, 13 file PHP** |
| PHPStan toàn bộ app | **PASS, no errors** |
| Newman Java | **144/144** |
| Newman PHP, route/config cache bật | **144/144** |
| So sánh 144 response status/format/body | **144/144 khớp** |
| So sánh meaningful HTTP headers của collection | **0 mismatch** |
| Probe bổ sung Origin, preflight, Accept, độ dài Unicode/status | **16/16 khớp** |
| DB cuối lượt | **Khớp: 15 insurance, 6 patient, 7 account fixture** |
| Checksum shared/config trước và sau | **39/39 file không đổi, không thêm/xóa file** |

Các command PHPUnit/Pint/PHPStan/Newman/comparator/probe/state cuối đều exit 0. Kết quả parity ở đây áp dụng cho **144 request collection + 16 probe đã chạy**, với mapping owner Oracle được khai báo như phần dưới; không phải khẳng định mọi request HTTP có thể có đều tương đương.

## Thay đổi

### Hai lỗi số bảo hiểm quá dài

`PatientInsuranceWriteFailure` trong module Patient tái hiện nhánh lỗi baseline Oracle `ORA-12899` đi vào general handler **500**, thay vì để MySQL 1406 đi vào nhánh constraint **400** của shared renderer. Không thêm `@Size`/max validation vào FormRequest.

- Repository kiểm tra độ rộng cột theo **byte UTF-8**, giữ hành vi `VARCHAR2(100)` và `VARCHAR2(20)` của baseline. Java thực tế báo `actual: 202` khi gửi 101 ký tự `Đ`; 51 ký tự `Đ` cũng vượt giới hạn 100 byte. Cả hai POST/PUT đã được đối chiếu.
- Exception của module là RuntimeException, nên renderer hiện có tự trả 500 và tiền tố `An unexpected error occurred: `. Giữ nguyên transaction service và rollback.
- Với owner mapping hợp lệ, body chứa đúng owner, bảng/cột, actual/maximum, newline, Oracle URL và SQL insert/update của Hibernate baseline. Không dùng response snapshot hoặc tên schema hardcode trong code nghiệp vụ.
- Các lỗi CHECK, NOT NULL, unique khác vẫn đi handler chung như trước. Test lowercase status, status rỗng/không hợp lệ, duplicate và ACTIVE vẫn đạt.

**Điều kiện triển khai để body lỗi Oracle khớp nguyên văn:** cấp biến môi trường **process** `PATIENT_INSURANCE_ORACLE_OWNER` bằng tên owner/schema của Java cần tương thích. Đây là dữ liệu phụ thuộc môi trường, vì chính Java cũng đưa tên schema thật vào exception. Lượt test lấy owner từ schema Oracle mới tạo và đưa vào container PHP bằng `docker run -e`; không sửa `.env`, shared hoặc config file. Code dùng `getenv`, hoạt động khi Laravel config cache bật.

Nếu không có mapping hoặc mapping sai cú pháp, module vẫn trả đúng **500**, nhưng giữ thông tin lỗi cột/driver và không tự bịa tên schema Oracle; khi đó body **không được tuyên bố parity nguyên văn**. Có test riêng cho trường hợp thiếu mapping.

Nguồn của `QUIRK-NEW`: baseline `exception/GlobalExceptionHandler.java:35,72`, `service/impl/PatientInsuranceServiceImpl.java:39,67` và `src/main/resources/db/migration/V1__create_tables.sql:140-148`. Nguồn và runtime chứng minh 12899/general 500 khác CHECK/unique 400; không đổi baseline Java để thuận tiện cho PHP.

### CORS và Content-Type

`PatientInsuranceJavaResponse` chạy ngoài pipeline JWT/CORS để xử lý được cả phản hồi 401 sớm, chỉ sửa response có URI của PatientInsurance. Không sửa shared middleware, renderer hoặc config CORS.

- Không có Origin: bỏ Access-Control-* mặc định mà PHP tự thêm, khớp Java.
- Có Origin: echo Origin và `Access-Control-Allow-Credentials: true`, khớp cấu hình Java.
- 401: charset `ISO-8859-1` như Java authentication entry point.
- Lỗi từ controller/service/parse: với Accept JSON, giữ text body và header `application/json` như Java; Accept `text/plain` hoặc `*/*` giữ text/plain UTF-8. Không đổi field-map JSON của Bean Validation.
- Preflight: Java thực tế trả **200**, danh sách methods như baseline, allow-headers có dấu phẩy/khoảng trắng, Vary đủ ba giá trị, **không Content-Type và không Max-Age**. Đã sửa theo probe Java thực, không dựa vào phỏng đoán default thư viện.
- `PatientInsurancePreflightResponse` tạm tắt default MIME trong lúc send rồi khôi phục, tránh PHP SAPI tự thêm `text/html` vào empty 200. Không thay đổi php.ini/config hoặc response endpoint khác.

Có test `/api/specialties` xác nhận response ngoài Insurance vẫn giữ header gốc UTF-8/CORS `*`. Middleware không đổi dữ liệu/body của endpoint khác.

### Đăng ký middleware và cache

Thêm `PatientServiceProvider` trong module; `backend/app/Providers/AppServiceProvider.php` chỉ thêm import và đăng ký provider đó. Cần wiring này vì JWT trả 401 trước route, còn đăng ký trong routes.php sẽ không hoạt động khi route cache. **Không có chỉnh sửa trong `backend/app/Shared/` hoặc `backend/config/`.**

Collection PHP cuối được chạy lại từ fixture sạch khi **Config=CACHED và Routes=CACHED**; cả 144 response vẫn khớp. Các probe thực cũng chạy với cả hai cache bật.

## Môi trường và cách so sánh

- JDK 21 / Oracle XE 21c / PHP image `healthcare-auth-check:local` / MySQL 8 thật, READ COMMITTED.
- Archive commit và hash kiểm lại trước khởi động. Archive SHA-256: `2bb44011357461ed6950c3054afd9de8aff62e6495fa353f29166ed6903692af`.
- JAR SHA-256: `ecb95073a50636844ccc32cbf06f1ef3abe5b0cfc498390946c2e37e000becf6`. Dùng JAR pin đã build có provenance, không build/sửa Java ở lượt này.
- Oracle schema tạm mới `INSURANCE38_*`, MySQL tmpfs riêng với `healthcare_test` cho PHPUnit và `healthcare_contract38` cho HTTP. Không dùng DB ứng dụng.
- Cùng fixture và request; account admin Java tự bootstrap không thuộc 7 account fixture. Đã đọc lại DB xác nhận patient/account fixture không đổi, không chuyển patient, failed writes rollback và hard-delete đúng.
- Body JSON so bằng parser thập phân lossless, giữ null/missing/list order; chỉ alias ID bảo hiểm sinh tự động. Không bỏ trường lỗi, không normalize owner/schema để giấu mismatch; PHP được cung cấp owner tương ứng qua process env.
- Headers collection giữ nguyên theo meaningfulHeaders của framework contract. Probe bổ sung so Content-Type, toàn bộ Access-Control-* và Vary; Vary được so như danh sách không phụ thuộc thứ tự, không bỏ trùng lặp.
- 16 probe bổ sung: success/401/404 có Origin; 404 Accept text/plain và wildcard; 401 không Origin; preflight GET/POST/PUT/DELETE; status dài 21 byte ở POST/PUT; insuranceNum Unicode 51/101 ký tự ở POST/PUT. Probe lỗi không tạo thay đổi DB.
- Không thêm pessimistic lock/@Version hay thay đổi quy tắc ACTIVE; không tuyên bố bảo đảm tranh chấp đồng thời ngoài baseline.

## Lệnh và artifact

```powershell
docker exec issue38-php php artisan test app/Modules/Patient/Tests/PatientInsuranceTest.php --compact --no-ansi --cache-directory=/tmp/insurance38-cache --log-junit=/tmp/insurance38-followup.junit.xml
docker exec issue38-php php vendor/bin/pint --test app/Modules/Patient app/Providers/AppServiceProvider.php
docker exec issue38-php php -d memory_limit=1G vendor/bin/phpstan analyse --no-progress --error-format=table
docker exec issue38-http php artisan route:cache
docker exec issue38-http php artisan config:cache
node .drafts/issue38/contract.cjs java
node .drafts/issue38/contract.cjs php
node .drafts/issue38/compare.cjs
node .drafts/issue38/followup-probes.cjs
node .drafts/issue38/state.cjs
```

Bằng chứng git-ignored giữ ở `.drafts/issue38/`:

- `followup-before/`: capture trước sửa; không ghi đè để giả kết quả.
- `followup-phpunit.log`, `followup-phpunit.junit.xml`, `followup-pint.log`, `followup-phpstan.log`.
- `followup-java.log`, `followup-php.log`, `contract/java-run.json`, `contract/php-run.json`.
- `contract/insurance.postman_collection.json`, `contract/java.json`, `contract/php.json`, `contract/report.json`.
- `followup-probes.json`: đủ 16 cặp response, mismatch rỗng.
- `contract/java-state.json`, `contract/php-state.json`, `contract/state-report.json`.
- `shared-config-before.json`, `shared-config-check.json`: checksum 39 file không đổi.
- `context.json`: schema và baseline provenance; `cleanup.json`: dọn môi trường tạm, trả Oracle về stopped ban đầu.

Các file shared/config, Java, frontend, model/migration và khung contract-tests không được sửa. Ngoài code/test/report trong Patient, chỉ có hai dòng wiring ở AppServiceProvider. Không commit/push/PR.
