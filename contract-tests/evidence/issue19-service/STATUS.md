# Issue #19 — MedicalServiceRequest/Result + PDF execution

Evidence assembled 2026-12-03T09:11:31.879Z (UTC). Java pin `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

**9 primary endpoints, 171 cases**. Current all-part audit: **49/49 primary endpoint contracts prepared**; this module contributes nine. Full #19 complete: false.

| Target | Collection | Cases | Assertions | Failed | DB matches | PDF byte/header matches |
|---|---|---:|---:|---:|---:|---:|
| java | service-request-result | 140 | 493 | 0 | 28/28 | 0/0 |
| local | service-request-result | 140 | 493 | 416 | 18/28 | 0/0 |
| java | service-pdf | 31 | 95 | 0 | 6/6 | 6/6 |
| local | service-pdf | 31 | 95 | 77 | 6/6 | 0/6 |

Harness 89 tests / 0 failures. Java verified: **true**. PHP parity: **false**. Complete live captures have zero transport error/redaction.

- service-request-result: 140/140 strict mismatches, 133 missing-route/pending, 7 header-only.
- service-pdf: 31/31 strict mismatches, 29 missing-route/pending, 2 header-only.
- PHP missing routes remain pending/failing. Anonymous 401 responses still retain header differences. Unchanged fixtures do not prove PHP workflow/rollback acceptance.

## Verified against live Java

- [x] Nine endpoints with success/negative and all seven roles plus anonymous; exact JSON Success wrapper, DTO/items/null/numeric/time contracts.
- [x] Four Page branches; global PAID visibility and MR-scoped unpaid visibility; pagination/default/empty/order/repeated sort.
- [x] DRAFT create, inactive rejection, zero/fractional price snapshots; billing MR/invoice totals and versions, transactional rollback.
- [x] Status transition/no-op, sample prerequisite, duplicate result 400; ADMIN/TECH writes and TECH result GET denied.
- [x] Workflow missing/unpaid/partial/completed/locked guards; pending Lab prevents auto-completion; actual result caller completes MR/Appointment and blocks later writes.
- [x] PDF multipart, nonexistent request upload, overwrite, denied overwrite, non-PDF bytes/empty file, missing part and missing-file empty 404.
- [x] Six independent expected bytes/hash/header checks plus Content-Length PM assertions; six Java filesystem checks with controlled backup/restore.
- [x] Endpoint-to-case-to-#41 matrix; original #18 files preserved.
- [ ] PHP implementation parity #41/#22/#23 and MySQL concurrency/lifecycle #14/#48.
- [x] All 49 primary endpoint contracts prepared.

## Observed quirks

- Duplicate service IDs produce generic Java 500: Hibernate reports multiple representations of the composite item being merged. Raw diagnostic with runtime entity identity remains captured; assertions constrain status/plain-text/generic prefix, not unstable object addresses.
- An unvalidated 501-character note reaches Oracle generic 500; a null list element also reaches repository generic 500. No Java or validation change was made.
- New request updatedAt is non-null because the request is saved before items/total are attached; createdAt and updatedAt are explicitly time-projected. Ten-character request code retains UUID dash; result createdAt stays unchanged after edit.
- Service GET results excludes TECHNICIAN, while result create/edit explicitly allows ADMIN and TECHNICIAN. Duplicate result is 400.

Replay/source/limits: [SERVICE19.md](../../SERVICE19.md). Matrix: [SERVICE_MATRIX19.md](../../SERVICE_MATRIX19.md).

Draft source/evidence synchronized into feat/19-contract-test working tree/index; main stays e186612. No commit/push/PR. Runtime, private env, uploads, dependencies and raw logs excluded.
