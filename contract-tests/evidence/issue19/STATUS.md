# #19 Scheduling / Appointment — actual execution status

Captured at 2026-12-03T09:11:29.898Z (UTC). Java baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

Scope: **15/49 endpoints, 279 cases**. Full issue #19 complete: **false**.
Main unchanged; work retained under .drafts/issue-19/. No commit, push or PR.

| Target | Collection | Responses | Assertions | Failed assertions | DB checks passed |
|---|---|---:|---:|---:|---:|
| java | scheduling | 108 | 354 | 0 | 7/7 |
| local | scheduling | 108 | 354 | 17 | 5/7 |
| java | appointment | 171 | 583 | 0 | 28/28 |
| local | appointment | 171 | 583 | 28 | 24/28 |

Framework: **89 tests, 0 failures** (PASS). This is harness validation, separate from live Java/PHP.

## Strict comparison

- scheduling: 108/108 strict mismatches; 86 header-only; 22 with payload/status/normalization differences. FAIL.
- appointment: 171/171 strict mismatches; 143 header-only; 28 with payload/status/normalization differences. FAIL.

Header-only differences are still failures; they are retained in the full reports. No business differences are normalized away.

## Findings and owners

- Shared/CI owner (#47): PHP emits access-control-allow-origin: * where this Java baseline does not emit it for these requests; inspect meaningful headers, not assertion counts alone.
- Shared JavaDate + Scheduling/Appointment owners (#11/#12/#13): fixed-fixture and generated fractional precision, updatedAt timing and parameter-conversion messages differ. Capture preserves both values.
- Scheduling (#11): inline-string date workbooks accepted by Java are rejected as invalid dates by PHP; numeric Excel date reaches CHECK. Corrupt input returns PHP 201 empty import, Java 400. Do not claim data import success on either side.
- Appointment (#13): wrong-amount text renders expected BigDecimal differently (150000 on the Oracle fixture, 150000.00 on PHP). Keep exact text, do not trim decimals to pass.
- Payment (#44), then Appointment (#13): MR/PR dispatch returns real Java results; PHP returns 500 because PaymentRecordService is absent. Pending integration, not a mock pass. MR/PR DB failures are recorded.

## Acceptance checklist

- [x] Requested 15 endpoints have executable success/negative/role/state cases, with explicit quirk exceptions.
- [x] Java live baseline executed before PHP; expected assertions verified on Java.
- [x] Original #18 framework/env/reset/fixture retained; #19 extensions use separate files.
- [x] Endpoint → case → implementation issue matrix provided.
- [x] Real DB readback checks slots/queue/version/payment/transactions/rollback; no concurrency claim.
- [ ] PHP matches Java contract (currently mismatches/pending dependencies).
- [ ] MySQL concurrent race/stale version and real expiry scheduler acceptance (#14/#46/#48).
- [x] All 49 primary endpoint contracts prepared; PHP parity/integration still pending.

Replay commands and normalization policy: [ISSUE19.md](../../ISSUE19.md).
Evidence is response-only and scanned for private env values/tokens. Private .runtime/env, request headers and raw application logs are excluded.
