# Issue #19 — LabTestRequest/Result and upload/download PDF

This extension covers all ten Lab endpoints EP-167..EP-176 in
[issue #19](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/19),
using implementation [#40](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/40)
as the detailed spec. Work stays in `.drafts/issue-19/contract-tests/`; inspected source/evidence
are copied to `contract-tests/` on the existing `feat/19-contract-test` branch. Main remains e186612.
No commit, push, PR, backend/frontend/Java change or update to the original #18 framework is performed.

## Source and scope

Pinned Java `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`; use the #18 archive/JAR provenance chain.
Read controller/DTO/mapper/entity/repository/service and Billing/Workflow callers directly from the archive.

- [LabTestRequestController.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/LabTestRequestController.java)
- [LabTestResultController.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/LabTestResultController.java)
- [LabTestRequestServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/LabTestRequestServiceImpl.java)

Deliverables:

- `collections/lab-request-result.postman_collection.json`: 147 cases / 513 assertions.
- `collections/lab-pdf.postman_collection.json`: 31 cases / 95 assertions.
- [LAB_MATRIX19.md](LAB_MATRIX19.md): endpoint → case → implementation issue.
- [lab-cases19.json](lab-cases19.json): expected status/text, category, time/ID whitelist and exact PDF hashes.
- [evidence/issue19-lab/STATUS.md](evidence/issue19-lab/STATUS.md): actual live execution, DB/file/byte checks, pending/mismatch report.
- `fixtures/lab19.mjs`: 86 additive rows / 542 declared values read back, on top of unchanged #18 plus the earlier MedicalRecord extension.
- `fixtures/lab19/`: two deterministic PDF revisions, non-PDF binary with invalid UTF-8 bytes, and zero-byte file.

This part contributes ten primary endpoints. The current all-part audit prepares **49/49 primary endpoints**.
PHP parity and independent integration acceptance remain pending.

## Tested behavior

All endpoints have seven-role + anonymous matrices using valid bodies/files. ADMIN can create requests
through its DOCTOR authority and upload as ADMIN, but cannot create/edit results because it does not inherit
TECHNICIAN. Direct detail and MR-scoped lists retain Java's lack of patient ownership filtering.

Create remains 200 with exact `{success:true,message:"Success",data:...}`. Tests keep inactive LabTest
acceptance, zero and fractional snapshot price, nullable note, ignored unknown fields, exact DTO/items keys,
numeric types and Billing MR/invoice totals. Missing item, duplicate composite key, null list item and
oversized note leave no partial request/item/billing/version changes.

List tests exercise all four repository branches: with MR, with MR+status, without MR, without MR+status.
Global results are PAID-only, MR-scoped results include UNPAID. Page metadata, default page=0/size=20,
negative page handling, empty/beyond/first/last pages and repeated `sort` parameters are checked against
actual Java. The separate `/medical-record/{id}` response is a List, not a Page. Explicit sort cases compare
exact aliases/order; arrays are not sorted by the comparison adapter to hide a difference.

Lifecycle follows NOT_COLLECTED → SAMPLE_COLLECTED → RESULT_AVAILABLE. Repeating SAMPLE_COLLECTED
is allowed and does not dirty the MR total/version. Manual NOT_COLLECTED/RESULT_AVAILABLE is rejected.
Duplicate Lab result returns **409** when the workflow allows reaching the duplicate check; after automatic
completion, workflow state rejection occurs first and returns **400** instead. Result editing retains resultDate,
accepts an unclipped 1100-character result, and is blocked for unpaid/partial/missing invoice or completed/locked MR.
Actual result creation invokes Workflow and updates MR/Appointment versions; a still-pending service prevents it.

Observed Java quirk: note has no DTO @Size but entity column length 500. A 501-character note reaches
Oracle ORA-12899 and the generic **500** handler in this runtime. This follows the live baseline rather than
changing Java/validation or inventing the generic DB-constraint 400. Source locations:
`LabTestRequestServiceImpl.java:83–84`, `LabTestRequest.java:45–46`, `GlobalExceptionHandler.java:71–74`.
Null labTestIds elements likewise have no per-element constraint and reach a generic 500 repository error.
Lab price null-fallback and orphan-parent branches cannot be seeded while preserving NOT NULL/FK constraints;
no database constraint is disabled to manufacture those states.

## PDF bytes, headers and controlled storage

Upload uses the actual multipart endpoint; request ID existence, MIME and extension are not validated by Java.
The test intentionally preserves that behavior for nonexistent ID, non-PDF bytes and empty file. Overwrite is
proved by A then B downloads with different expected hashes. A denied overwrite must leave A unchanged.
Missing multipart part uses the source handler's 500; missing file is 404 with zero bytes and no Content-Type.
Success download must be raw binary with application/pdf, exact `attachment; filename="lab_<id>.pdf"`,
Content-Length and byte count. It must never be an ApiResponse wrapper.

All six downloads are independently checked in Node against expected length/base64/SHA-256, including
non-UTF8 bytes and empty file. Comparison still preserves raw binary values and headers; it only aliases
the known numeric ID in the exact filename format. Matching two equally corrupt downloads is not a pass.

Java writes only under this draft's `uploads/lab`. The runner manages **six explicit fixture paths**:
five constant synthetic IDs in `2140019001..2140019005` plus one seeded request ID. It validates each path,
backs up all preexisting bytes before clearing those paths, reads back the actual files after HTTP, and restores
the originals/removes only newly created files in `finally`. No recursive deletion or real document input is used.
PHP storage is not directly inspected: real HTTP download bytes are authoritative when the route exists.
The current PHP routes are absent and cannot establish filesystem parity. Do not replace them with a fake pass.

## Replay from the draft

Use Node >=22, npm and the #18 verified Java archive/setup described in RUNBOOK.md. Test project is
`healthcare-contract18-clean-issue19`; DBs CONTRACT18 / healthcare_contract18. Keep main/application DBs untouched.

```powershell
node scripts/build-lab19.mjs
# Setup only if services are not already running; uses retained test volumes.
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -Project healthcare-contract18-clean-issue19
node scripts/run-lab19.mjs java lab-request-result
node scripts/run-lab19.mjs java lab-pdf
node scripts/run-lab19.mjs local lab-request-result
node scripts/run-lab19.mjs local lab-pdf
node scripts/compare-lab19.mjs lab-request-result
node scripts/compare-lab19.mjs lab-pdf
node scripts/test-report.mjs
node scripts/status-lab19.mjs
```

Read each command's exit code: failed/pending parity returns 1. Every suite resets/seeds its target and
checks every declared extension value; use one suite at a time per target. Java runs before PHP.
The unchanged #18 runner validates HTTP fixture identity and captures response-only provenance.

Direct Newman interface remains available after seeding:

```powershell
node scripts/fixtures-lab19.mjs java
npx newman run collections/lab-request-result.postman_collection.json -e env/java.json
```

Repository form remains `npx newman run contract-tests/collections/<module>.postman_collection.json -e contract-tests/env/<env>.json`.
Prefer `run-lab19` for PDF: it supplies controlled file backup/reset/restore plus DB and byte evidence.
Raw env/tokens, runtime, uploads, node_modules and raw logs are excluded from branch source/evidence.

Original #18 scripts/fixture/normalization stay unchanged. The Lab adapter binds only generated numeric IDs,
known LTR code relationships and listed current timestamps. Null, money, status, Page shape/count/order,
version, unknown/extra/missing fields, header/charset and fractional precision remain significant.
Harness tests mutate those properties and also verify code-marker/type collisions fail, byte corruption fails,
controlled paths reject traversal, and backup/restore retains preexisting bytes.

## Pending acceptance

Current PHP backend lacks Lab routes (#40), with Billing/Workflow dependencies #22/#23. Its actual route 404
and JWT 401 are recorded; expected Java assertions are not changed. Unmodified-fixture DB matches do not
prove nonexistent PHP guard/rollback logic. PHP module PHPUnit/Pint/PHPStan are N/A for this contract-only
change because no PHP file changed and this module is absent. MySQL implementation locking/concurrency
acceptance remains #40/#48, not inferred from Oracle or the Node harness.

One PHP JSON attempt ended natively before producing a capture. It was rerun independently and completed;
the initial code and final replay result are retained, and incomplete execution is excluded from acceptance.
Stop only the dedicated project and verified baseline PID after saving evidence; retain volumes for continuation.

Current full replay, corrections and acceptance limits: [FINAL_REVIEW19](evidence/issue19-completion/FINAL_REVIEW19.md).

Final review strengthened the independent byte gate to require exact PDF Content-Type and
`lab_<id>.pdf` Content-Disposition, so passing stored flags cannot hide identical wrong headers.
