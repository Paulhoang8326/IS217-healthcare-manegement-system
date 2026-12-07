# Issue #19 — MedicalRecord / Billing / Workflow evidence

Evidence assembled 2026-12-03T09:11:30.957Z (UTC). Java baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

Six primary endpoints EP-161..EP-166 plus focused caller probes. Current all-part audit: **49/49 primary endpoints prepared**; this module contributes six.
The 45 supporting caller cases do not count as full Lab/Service/Payment endpoint acceptance.

| Target | Collection | Cases | Assertions | Failed assertions | DB matches |
|---|---|---:|---:|---:|---:|
| java | medical-record | 111 | 396 | 0 | 26/26 |
| local | medical-record | 111 | 396 | 328 | 5/26 |
| java | medical-record-services | 45 | 195 | 0 | 32/32 |
| local | medical-record-services | 45 | 195 | 162 | 15/32 |

Framework: 89/89 tests pass, failures=0. Not a Java/PHP parity claim. All four HTTP captures have zero transport errors and zero redactions.

## Actual conclusion

Java contract expected verified: **true**. PHP parity: **false**. Full #19 complete: **false**.
- medical-record: 111 compared, 111 strict mismatches, 105 missing-route/pending implementation; 6 header-only mismatches.
- medical-record-services: 45 compared, 45 strict mismatches, 45 missing-route/pending implementation; 0 header-only mismatches.
- PHP route-not-found JSON is preserved as the actual response. Six anonymous MR calls still return 401; header differences remain strict failures.
- PHP DB matches for unchanged negative-path fixtures do not demonstrate that a missing implementation passed ownership, rollback, locking or optimistic guards.

## Acceptance coverage

- [x] Six API success/negative/7-role/anonymous cases; malformed JSON, wrong types, validation, unknown enum/ID, duplicate and invalid states.
- [x] Ownership difference between getById/list/modify; ADMIN PATIENT-authority list quirk; list filters AND, date lower-inclusive/upper-exclusive and ordering.
- [x] Real stale version 409, later valid update, stale replay rejection, null no-op, COMPLETED editable and LOCKED rejected; Oracle version/state readback.
- [x] Actual Billing initialization through MR create; owner/requestCode/zero invoice and duplicate create preservation.
- [x] syncBilling through Lab/Service/Payment callers: missing invoice, snapshot sum across request statuses, UNPAID/PARTIAL/exact/overpaid, expected zero despite received > 0, paidAt unchanged, no-op version and nested caller rollback.
- [x] Actual Workflow callers: all four MR states, missing/unpaid/partial/paid invoice, empty/lab/service/both/mixed result states, auto-completion from results and blocked result edits afterward.
- [x] MR and Appointment versions checked after completion; already-completed Appointment retains version; invoice absence does not prevent empty auto-completion.
- [x] Explicit endpoint → case → implementation issue matrix; #18 source/framework unchanged.
- [ ] PHP guarded update/integration parity and MySQL concurrent transactions pending implementation #22/#23/#39/#40/#41/#44.
- [ ] Direct service null/unsaved arguments and independent lock-lifetime/races (no HTTP entry point); implementation service tests #22/#23/#48.
- [x] All 49 primary endpoint contracts prepared; PHP integration remains pending.

## Java response timing quirk

The API response may carry the pre-final-flush version: manual complete/lock return version 0 while the subsequent DB version is 1; edit plus auto-completion returns version 1 while DB version becomes 2. Both raw response and DB evidence are retained. Do not normalize version or refresh responses to hide this behavior.

Source, replay commands and limitations: [MEDICAL_RECORD19.md](../../MEDICAL_RECORD19.md). Matrix: [MEDICAL_RECORD_MATRIX19.md](../../MEDICAL_RECORD_MATRIX19.md).

Source/evidence synchronized to feat/19-contract-test working tree without commit/push/PR. main remains at e186612. Runtime, private env, node_modules and raw logs are excluded from the branch.
