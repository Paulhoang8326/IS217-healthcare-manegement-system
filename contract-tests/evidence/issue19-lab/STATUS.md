# Issue #19 — LabTestRequest/Result + PDF execution

Evidence assembled 2026-12-03T09:11:31.404Z (UTC). Java pin `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

**10 primary endpoints, 178 cases**. Current all-part audit: **49/49 primary endpoint contracts prepared**; this module contributes ten. Full #19 complete: false.

| Target | Collection | Cases | Assertions | Failed | DB matches | PDF byte matches |
|---|---|---:|---:|---:|---:|---:|
| java | lab-request-result | 147 | 513 | 0 | 27/27 | 0/0 |
| local | lab-request-result | 147 | 513 | 431 | 17/27 | 0/0 |
| java | lab-pdf | 31 | 95 | 0 | 6/6 | 6/6 |
| local | lab-pdf | 31 | 95 | 77 | 6/6 | 0/6 |

Harness 89 tests / 0 failures. Java expected verified: **true**. PHP parity: **false**. All captures are complete live HTTP, with zero transport error/redaction.

- lab-request-result: 147/147 strict mismatches, 139 missing-route/pending, 8 header-only.
- lab-pdf: 31/31 strict mismatches, 29 missing-route/pending, 2 header-only.
- PHP is missing Lab routes; anonymous JWT guards still return 401. Route-not-found JSON and header mismatches are retained as failures, not normalized into pass.
- PHP unchanged-fixture DB matches and a missing-route download are not proof of successful guard/rollback/file handling.

## Checked against actual Java

- [x] All 10 API success/negative/7-role/anonymous cases, exact Success wrapper, request/items/result field sets, null/numeric/time types.
- [x] Four Page branches with global PAID-only and MR-scoped unpaid visibility; separate List endpoint, empty/default/beyond/negative page, repeated sorting and deterministic order.
- [x] DRAFT creation, inactive/zero/decimal snapshot prices, missing/duplicate/null item and oversized note rollback; MR/invoice total/version readback.
- [x] NOT_COLLECTED → SAMPLE_COLLECTED → RESULT_AVAILABLE; same-state no-op; only manual SAMPLE_COLLECTED; duplicate result 409, not the MedicalService 400 behavior.
- [x] Result edit permitted while IN_PROGRESS/PAID and other service pending; resultDate unchanged after edit; missing/unpaid/partial/locked guards; auto-completion changes MR/Appointment versions and blocks later edit/replay.
- [x] Real PDF upload/download for existing and nonexistent request ID, overwrite A→B, denied overwrite leaves A, non-PDF bytes and empty file accepted per source, required part failure, missing file 404 empty.
- [x] PDF Content-Type, exact Content-Disposition filename, exact Content-Length, all six actual download base64/byte-count/SHA-256 values independently checked against fixtures.
- [x] Six Java filesystem checks before restore, six explicitly managed paths only, backup/restore of preexisting bytes, no unrelated file deletion; PDF endpoints do not change DB rows.
- [x] Endpoint → case → implementation #40 matrix; original #18 framework unchanged.
- [ ] PHP implementation/integration and MySQL lock/race acceptance #40/#22/#23/#48.
- [x] All 49 primary endpoint contracts prepared; PHP integration remains pending.

## Observed baseline quirks and replay integrity

- Oversized note has no DTO @Size; on this pinned Java/Oracle runtime, 501 characters cause ORA-12899 through generic 500, not a validation map or generic DataIntegrity 400. Source: LabTestRequestServiceImpl.java:83–84, LabTestRequest.java:45–46, GlobalExceptionHandler.java:71–74. Expected follows live baseline.
- A null list element is not Bean-validated and reaches repository generic 500; no extra per-element @NotNull was added.
- First PHP JSON process exited natively before producing a capture. It was replayed separately and completed all 147 responses; initial and final exit codes are kept. No incomplete run was exported as acceptance.
- PDF final replay includes exact Content-Length checks on both targets. Byte and file tests are separate from text-only PM assertions; matching corrupt captures would still fail expected fixture hashes.

Replay, sources, scope and filesystem policy: [LAB19.md](../../LAB19.md). Matrix: [LAB_MATRIX19.md](../../LAB_MATRIX19.md).

Draft source and inspected evidence are synchronized into feat/19-contract-test working tree/index; main stays e186612. No commit/push/PR. Private runtime/env/node_modules/raw logs are excluded.
