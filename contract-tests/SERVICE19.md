# Issue #19 — MedicalServiceRequest/Result and PDF

This extension covers nine endpoints EP-177..EP-185 from
[issue #19](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/19),
with implementation [#41](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/41).
Development and execution stay in `.drafts/issue-19/contract-tests/`; sanitized source/evidence
are copied and staged on existing `feat/19-contract-test`. Main stays at e186612.
No commit, push, PR, backend/frontend/Java or original #18 framework changes.

## Sources and deliverables

Java pin: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`. The existing #18 source archive/JAR
provenance chain is retained in each live capture. Controller, DTO, entity, repository,
inline response mapping and Billing/Workflow callers were read from that archive.

- [MedicalServiceRequestController.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/MedicalServiceRequestController.java)
- [MedicalServiceResultController.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/MedicalServiceResultController.java)
- [MedicalServiceRequestServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/MedicalServiceRequestServiceImpl.java)

- `collections/service-request-result.postman_collection.json`: 140 cases / 493 assertions.
- `collections/service-pdf.postman_collection.json`: 31 cases / 95 assertions.
- [SERVICE_MATRIX19.md](SERVICE_MATRIX19.md): endpoint → case → implementation #41.
- [service-cases19.json](service-cases19.json): explicit expected statuses/messages, bindings,
  timestamp whitelist and PDF length/SHA-256 values.
- [evidence/issue19-service/STATUS.md](evidence/issue19-service/STATUS.md): complete live
  Java/PHP response-only captures, comparisons, DB/file/byte readback and pending report.
- `fixtures/service19.mjs`: 123 additive rows / 866 declared values read back on each target,
  after unchanged #18 and MedicalRecord seed. No Lab extension seed dependency.
- `fixtures/service19/`: two PDF revisions, invalid-UTF8 non-PDF binary and empty file;
  local binary Git attributes preserve PDF xref bytes across Windows checkouts.

This part contributes nine primary endpoints. The current all-part audit prepares **49/49 primary endpoints**;
PHP parity and independent integration acceptance remain pending.

## Contracts verified on Java first

All nine endpoints have seven-role plus anonymous cases, executable assertions and both
success/negative paths. Service result creation/edit explicitly permits ADMIN/TECHNICIAN;
GET results permits ADMIN/DOCTOR/PATIENT and denies TECHNICIAN even for an existing result.
Direct reads retain the baseline's lack of patient ownership filtering.

Create returns 200 and the exact Success wrapper/request/items keys. DRAFT validation,
inactive rejection, zero and fractional snapshots, VND, null fields, ignored unknown keys,
numeric types and billing MR/invoice totals/version are checked. Code is the first ten
uppercase UUID characters, including the dash. Initial save precedes attaching items/total,
so createdAt and updatedAt are both non-null/generated on creation.

All four Page branches are covered: optional MR with/without status, global with/without
status. Global is PAID-only; MR-scoped includes unpaid. Default/negative/first/last/beyond/
empty pages, repeated sort and deterministic ID ordering are asserted. Arrays are never
sorted by the comparison adapter. Service has no separate MR-scoped List endpoint.

Status follows NOT_COLLECTED → SAMPLE_COLLECTED → RESULT_AVAILABLE. Only manual
SAMPLE_COLLECTED is allowed; repeating it is a no-op. Result creation needs collected sample.
Duplicate result is **400**. Workflow state precedes duplicate checks, including replay after
auto-completion. A pending Lab prevents completion; the real result caller with no pending
request completes MR and Appointment, increments versions, then blocks edits/replay.
Result createdAt survives edits, including 1100-character content. DRAFT, unpaid, partial,
missing invoice, COMPLETED and LOCKED guards preserve DB state and existing result data.

Missing/inactive/duplicate/null-item/oversized-note creates leave no partial request/item
or changed MR/invoice/version. Duplicate composite service IDs produce a generic 500 Hibernate
merge error on this runtime; raw diagnostics remain captured. Tests require status/plain text/
generic handler prefix because JVM entity identity addresses are unstable. Oversized note has
no DTO size constraint and reaches Oracle generic 500; null list elements reach repository
generic 500. No added validation or Java fix changes the expected baseline.
Null catalog price and missing-parent branches cannot be seeded under existing NOT NULL/FK
constraints; no constraint was disabled to manufacture them.

## PDF storage and comparison

Real multipart calls cover an existing request, unknown request ID, A→B overwrite, denied
overwrite retaining A, non-PDF bytes/extension, empty file and missing file part. The baseline
does not validate request existence, MIME, extension or nonempty upload. Missing download
is 404 empty without Content-Type. Success must be raw binary, application/pdf, exact
`attachment; filename="service_<id>.pdf"` and Content-Length.

Six downloads are independently checked against expected bytes/length/SHA-256 plus headers,
including empty and invalid-UTF8 content. Matching two corrupted captures cannot satisfy this
expected-fixture gate. Comparison aliases only known numeric IDs and exact correct service
filenames, binds the generated UUID code across create/read, and explicitly projects current
timestamps while keeping fraction precision. Money/currency/null/version/order/keys/headers
and raw binary data remain exact. Raw runtime 500 diagnostics are not broadly normalized.

Only six fixed synthetic paths under draft `uploads/service` are managed: IDs
`2140021001..2140021005` and one seeded request. Paths are validated; all preexisting bytes
are backed up before clearing, files are read back after HTTP, then restored in `finally`.
Only files newly created at those paths are removed. No recursive deletion or real document
input. PHP storage is not directly inspected; HTTP bytes remain the acceptance gate.

## Replay

Use the existing #18 setup/runbook to start the dedicated loopback project
`healthcare-contract18-clean-issue19`, DBs CONTRACT18 / healthcare_contract18 and verified Java
on 18019, PHP on 18018. Never target an application database. From the draft:

```powershell
node scripts/build-service19.mjs
node scripts/run-service19.mjs java service-request-result
node scripts/run-service19.mjs java service-pdf
node scripts/run-service19.mjs local service-request-result
node scripts/run-service19.mjs local service-pdf
node scripts/test-report.mjs
node scripts/status-service19.mjs
```

Each suite seeds independently. Execute sequentially because seed resets the isolated DB.
The status command exports only sanitized evidence and exits 1 while PHP parity fails.
It checks complete expected case IDs, source/collection/manifest hashes, zero transport errors/
redactions and passing harness tests. Native exit codes from the actual PHP replay are saved
in `service-local-exit19.json`; both runs completed with expected failure exit 1.

Java: 588 assertions, 34 DB checks, six byte/header and six filesystem checks passed.
Harness: 65 tests passed. PHP: 416 JSON +77 PDF assertion failures, 162 route-not-found cases
and nine anonymous header-only mismatches. Fixture-only DB matches do not prove implementation
guard/rollback behavior. No PHP expected result was changed to hide pending #41/#22/#23.

MySQL lifecycle/locking/concurrency belongs to #14/#48 and reuses these contracts.
Do not infer race acceptance from sequential HTTP/fixture checks; updateStatus uses findById
on the request while Workflow locks the MR, matching Java source.
Stop only the verified draft Java process/config/listener and this dedicated Compose project;
keep volumes. Do not commit, push or open a PR.

Current full replay, corrections and acceptance limits: [FINAL_REVIEW19](evidence/issue19-completion/FINAL_REVIEW19.md).
