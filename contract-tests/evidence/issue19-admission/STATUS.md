# Issue #19 — Admission execution

Assembled 2026-12-03T09:11:32.462Z (UTC); Java pin `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

**8 primary endpoints, 187 cases (183 primary + 4 supporting Bed calls)**. Current all-part audit: **49/49 primary endpoints prepared**; this module contributes eight. Full #19 complete: false.

| Target | Cases | Assertions | Failed | Runtime failures | DB matches |
|---|---:|---:|---:|---:|---:|
| java | 187 | 672 | 0 | 0 | 56/56 |
| local | 187 | 672 | 567 | 567 | 13/55 |

Harness **89 tests / 0 failures**. Java verified: **true**. PHP parity: **false**. Both captures are complete live HTTP with zero transport errors/redactions.

Strict comparison: 187/187 mismatches; 179 route-not-found/pending; 8 header-only.
Pending breakdown: 175 Admission #42 cases; 4 supporting Bed #24 calls.
- Missing PHP routes remain failures/pending. Anonymous auth/header differences are kept. Unchanged fixture DB matches do not establish implementation guard/rollback acceptance.

## Checked against Java

- [x] Eight endpoints: success/negative plus eight roles (including real DB-backed NURSE) and anonymous; exact unwrapped DTO/List, numeric/null/date and nested mappings.
- [x] Patient/MedicalRecord/bed existence and guard precedence; MR COMPLETED, unique MR 409, unavailable beds, discharge date validation, no added ownership/conclusion rule.
- [x] All 16 state transitions, three allowed edges, no-op/terminal rejections; atomic bed occupancy/release and unchanged failed state.
- [x] PENDING create does not reserve bed, same bed shared by pending requests, occupied admit blocked, cancellation releases OCCUPIED only.
- [x] Real Bed caller changes price after admission; discharge uses current price, leap-year two-day/one-day/zero-price charges and overwrites a prefilled discharge date.
- [x] Vital create only ADMITTED; edits allowed PENDING/ADMITTED/CANCELLED and rejected DISCHARGED; NURSE/DOCTOR callers, zero/negative values, untrimmed/unstructured BP, exact constraints and DB rollback.
- [x] Oracle DATE timestamp persistence relation checked independently; no MR/APT version, billing or invoice side effects.
- [x] Endpoint → case → #42 matrix; supporting Bed #24 calls separate; original #18 framework retained.
- [ ] PHP #42 parity and MySQL concurrency/lifecycle #14/#48.
- [x] All 49 primary endpoint contracts prepared.

## Runtime observations and replay integrity

- Repository List queries have no ORDER BY. PM assertions check exact membership/count, not invented insertion order. The comparator preserves actual array order and reports any cross-target ordering difference.
- ADMISSION_RECORD.RECORD_DATE is Oracle DATE. Create response retains the in-memory fractional LocalDateTime, later reads/edits retain its original whole second with no fraction. Explicit comparison bindings enforce this relation; each response still preserves its own fraction precision.
- BP length 21 has no DTO size constraint and reaches ORA-12899 generic 500 for create/edit; no Java/schema/validation change is made.
- Exploratory runs exposed ordering assumptions and an escape error in the new collection guard. These were corrected and the guard was tested. Only the final complete replay with zero Java runtime/assertion failures is exported as acceptance.

Sources, replay and limits: [ADMISSION19.md](../../ADMISSION19.md). Matrix: [ADMISSION_MATRIX19.md](../../ADMISSION_MATRIX19.md).

Draft source/evidence synchronized into feat/19-contract-test working tree/index. main remains e186612. No commit/push/PR. Private runtime/env, uploads, dependencies and raw logs excluded.
