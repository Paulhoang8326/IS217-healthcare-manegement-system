# Issue #19 — Admission requests, lifecycle and vital records

This extension prepares eight primary endpoints EP-186..EP-193 from
[issue #19](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/19),
using implementation [#42](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/42).
Development and execution remain in `.drafts/issue-19/contract-tests/`; sanitized source/evidence
are copied and staged on existing `feat/19-contract-test`. Main remains at e186612.
No commit, push, PR, Java/backend/frontend/CI change or edit to original #18 framework files.

## Sources and scope

Pinned Java: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`. Reuse the existing #18 archive/JAR
provenance chain, environment, loopback identity check, Newman runner and DB reset guards.
Controller, DTO, mapper, entity, repository and service were read from that archive.

- [AdmissionController.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/AdmissionController.java)
- [AdmissionServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/AdmissionServiceImpl.java)
- [AdmissionRequestMapper.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/mapper/AdmissionRequestMapper.java)
- [AdmissionRecordMapper.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/mapper/AdmissionRecordMapper.java)
- [AdmissionRecord.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/entity/AdmissionRecord.java)
- [BedServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/BedServiceImpl.java)

Deliverables:

- `collections/admission.postman_collection.json`: **187 cases / 672 assertions**.
  183 primary cases plus four supporting Bed calls (GET room beds and PUT bed price, #24).
  These two supporting endpoints do not increase the eight Admission primary endpoints.
- [ADMISSION_MATRIX19.md](ADMISSION_MATRIX19.md): endpoint → test → implementation #42/#24.
- [admission-cases19.json](admission-cases19.json): expected status/text, primary/support
  classification, generated ID bindings and explicit timestamp whitelist/persistence rule.
- `fixtures/admission19.mjs`: **131 additive rows / 1053 declared values read back** on each
  target, after the unchanged 105-row #18 seed. No previous #19 extension seed dependency.
- [evidence/issue19-admission/STATUS.md](evidence/issue19-admission/STATUS.md): actual complete
  Java/PHP response captures, strict comparison, independent DB readback, exit codes and pending.

This part contributes eight primary endpoints. Aggregate prepared coverage is **49/49 primary endpoints**.
PHP parity and independent MySQL concurrency/lifecycle acceptance remain pending.

## Authority and response contracts

All eight endpoints have the seven original roles, real DB-backed NURSE and anonymous cases.
NURSE is an additive role/account fixture, not a modified seed or claim-only bypass. The existing
JWT algorithm/key and account-backed authority resolution are reused; private tokens stay in env.
ADMIN retains Java JwtFilter's DOCTOR/RECEPTIONIST/PATIENT authorities. NURSE can list/create/edit
vitals but cannot list/detail/create/change Admission requests. A different PATIENT can query the
other fixture patient's admissions because Java adds no ownership comparison.

Admission responses are **unwrapped DTO/List**, with 201 for create and createRecord, 200 for
other successes. Exact camelCase key sets, numeric IDs/money/heartRate/temperature, null fields,
dates and nested patient/bed/room mapping are preserved. Missing/parse/constraint/auth errors
retain their own handlers and shapes. Query page/size/status/sort do not turn getAll into a Page.

Repository lists have **no ORDER BY**. PM assertions require exact IDs/membership/count, not
insertion order. Java execution demonstrated physical row ordering can differ after resets.
The comparator preserves captured array order, so cross-target ordering differences remain
visible as strict mismatches; no collection sorting is added to hide a difference.

## Admission lifecycle and prices

Create validates patient → MR existence → MR COMPLETED → duplicate MR → bed existence/status
→ discharge date. Tests verify this precedence, including duplicate 409 before missing bed and
MR state before bed lookup. A COMPLETED MR with null conclusion and different patient is accepted:
the service does not call the eligibility helper or add ownership/conclusion constraints.
Missing patient/MR/bed, non-COMPLETED MR, occupied/maintenance bed and invalid dates leave no request.

PENDING create leaves the bed AVAILABLE, totalPrice null, and retains an optional dischargeDate.
Multiple pending requests can share a bed. Future/past admission dates are accepted without
invented temporal validation. The 4×4 matrix covers all states and all 16 requested transitions:
only PENDING→ADMITTED/CANCELLED and ADMITTED→DISCHARGED succeed. Same-state and terminal
transitions fail. Admit checks current availability before making the bed OCCUPIED. A second
pending request cannot admit into that occupied bed. Cancel releases OCCUPIED to AVAILABLE but
leaves MAINTENANCE unchanged, matching source even when the pending admission did not occupy it.

Discharge requires dischargeDate strictly after admissionDate and calculates current bed price
× DAYS.between. The real flow admits at 1250.50, updates the bed through #24 to 2000.25, then
discharges 2028-02-28→2028-03-01 for **4000.50** (leap-year two days). Separate cases cover one
day (1250.50), zero-price charge and replacing a prefilled dischargeDate. Non-discharge status
updates ignore body dischargeDate. Invalid discharge leaves request/bed unchanged. Final DB
readback confirms every matrix state/price/date/bed, and no MR/APT version or billing side effect.

## Vital state, validation and time

Only ADMITTED permits createRecord. UpdateRecord blocks only DISCHARGED: editing seeded
PENDING/CANCELLED records succeeds. These seeded states preserve NOT NULL/FK/check constraints;
they test the service's actual state guard without fabricating a new API transition.
Tests cover NURSE and DOCTOR writes, closed reads, later blocked edits/creates, exact required/
blank/null maps, malformed/type errors, ignored fields, untrimmed/unstructured BP and zero/negative
heartRate/temperature. No clinical min/max/pattern is added. BP length 21 has no DTO @Size;
both create/edit reach Oracle ORA-12899 through generic 500. Readback proves rollback.

`AdmissionRecord.prePersist` sets LocalDateTime.now. The actual Oracle column
`ADMISSION_RECORD.RECORD_DATE` is **DATE**, independently verified via USER_TAB_COLUMNS.
The immediate create response retains the in-memory fraction, while subsequent reads/edits retain
the original whole second, without fraction. Expected checks enforce this specific relation and
do not claim byte-equal creation/read timestamps. The timestamp is not reset on edits.
The comparator validates create/read/edit bindings by numeric record ID, locates generated
records in unsorted lists by ID, and preserves each response's own fraction precision. Null,
out-of-window times, changed whole seconds or retained fractions on persisted reads are rejected.
All other date strings, keys, nulls, values, amounts, headers and array order stay exact.

## Replay and acceptance

Use existing #18 setup/runbook for dedicated project `healthcare-contract18-clean-issue19`,
Oracle CONTRACT18 / MySQL healthcare_contract18, Java loopback 18019 and PHP loopback 18018.
Never target an application database. From this draft, execute sequentially:

```powershell
node scripts/build-admission19.mjs
node scripts/run-admission19.mjs java
node scripts/run-admission19.mjs local
node scripts/test-report.mjs
node scripts/status-admission19.mjs
```

Each target run resets only its fixed isolated database and validates every seed value. Java
must finish first. The status gate checks collection/manifest hashes, exact complete case IDs,
zero redactions/transport errors, source/JAR provenance, harness pass and Java-before-PHP timing.
Only final complete evidence is exported; expected parity failure makes status exit 1.
Keep actual PHP process exits in `reports/admission-local-exit19.json` when replaying.
Exploratory ordering assumptions and the new guard's escape error were corrected before final
acceptance. Harness now compiles and exercises collection prerequisites as well as item scripts.

Final Java: **672/672 assertions, 56/56 DB checks**, zero runtime failures/transport/redactions.
Harness: **89/89 tests**. PHP has 567 assertion failures, 13/55 fixture-only DB matches,
175 missing Admission routes and four missing supporting Bed calls; eight anonymous cases differ
only in headers. Both targets have complete captures and zero transport errors/redactions;
missing implementation is not normalized into pass, and fixture-only negative-path matches
are not evidence of implemented guard/rollback behavior.

Admission repositories declare no locking annotation. MySQL race/lifecycle acceptance belongs
to #14/#48 and reuses these expected contracts; sequential tests do not establish concurrency
acceptance or authorize adding locks to the port. Dead `Invalid status` default is unreachable
after enum deserialization plus transition validation; no fabricated HTTP case targets it.
Orphan FK branches are not manufactured by disabling constraints.

Stop only the verified draft Java PID/JAR/config/listener and this dedicated Compose project
(including profile java), keeping volumes. Source/evidence may be synchronized/staged;
do not commit, push or create a PR.

Current full replay, corrections and acceptance limits: [FINAL_REVIEW19](evidence/issue19-completion/FINAL_REVIEW19.md).
