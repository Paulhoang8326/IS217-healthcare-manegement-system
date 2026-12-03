# Issue #19 — MedicalRecord, Billing and Workflow

Six primary endpoints EP-161..EP-166, implementation [#39](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/39), with focused real-caller integration for
[Billing #22](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/22) and
[Workflow #23](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/23).
Contract spec: [#19](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/19).
Java baseline is `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8` from #18's verified source archive/JAR chain.

Work continues under `.drafts/issue-19/contract-tests/`. Source and inspected evidence are also
copied into `contract-tests/` on the already existing `feat/19-contract-test` branch for review.
No commit, push, PR, backend/Java/frontend/CI change or main ref update is authorized or performed.
Private `.runtime`, real env, dependency, uploads and raw report/log directories are excluded from the branch copy.

## Deliverables and scope

- `collections/medical-record.postman_collection.json`: 111 cases / 396 assertions.
- `collections/medical-record-services.postman_collection.json`: 45 supporting caller cases / 195 assertions.
- [MEDICAL_RECORD_MATRIX19.md](MEDICAL_RECORD_MATRIX19.md): endpoint → case → implementation issue.
- [medical-record-cases19.json](medical-record-cases19.json): stable IDs, expected status/text, binding/volatile whitelist.
- `fixtures/medical-record19.mjs`: 224 additive rows on top of 105 #18 rows; every seed checks 1888 declared values, FK/code/time/price/state included.
- [evidence/issue19-medical-record/STATUS.md](evidence/issue19-medical-record/STATUS.md): live results, failed/pending coverage and exact response/DB evidence.

This part contributes six primary endpoints. The current all-part audit prepares **49/49 primary endpoints**.
The 45 caller probes remain separate from full module integration acceptance.
No direct service test route or modified Java source is used.

## Spec and baseline sources

Existing #17 inventory/source map/quirks remain untouched. Read Java controller, DTO, mapper,
`MedicalRecordServiceImpl`, `MedicalRecordBillingServiceImpl`, `MedicalRecordWorkflowServiceImpl`,
their repositories, plus Lab/MedicalService/Payment caller implementations in the pinned archive.

- [MedicalRecordServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/MedicalRecordServiceImpl.java)
- [MedicalRecordBillingServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/MedicalRecordBillingServiceImpl.java)
- [MedicalRecordWorkflowServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/MedicalRecordWorkflowServiceImpl.java)

MedicalRecord tests preserve QN-06/QN-07 and ADMIN authority QN-01: detail has no ownership check,
list restricts PATIENT authority (including ADMIN without Patient profile), modification checks doctor
ownership, COMPLETED is editable and empty requests count as ready. Update null fields are ignored;
blank initialDiagnosis is permitted by the update DTO, which lacks @NotBlank.
No extra conclusion, payment, invoice or at-least-one-request requirement is added to completion or lock.

Stale version is tested with the actual request.version contract and real persistence. Failed replay
cannot overwrite notes. Valid update then null no-op leaves the expected DB version and original fields.
The API's version/updatedAt can precede final JPA flush: response versions and final DB versions are
recorded separately, never normalized. MR/Appointment version propagation and an already-completed
Appointment that must not be dirtied are checked explicitly.

Billing is called through actual MR creation, Lab/Service creation/status changes and Payment cash.
Checks cover initialize owner and MR-code/zero invoice; sync missing invoice, sums both request groups
across statuses using snapshot prices, zero/null sum of absent groups, partial/exact/overpaid states,
expected=0 despite received>0, paidAt preservation, unchanged sum/no-op version, and rollback of MR,
invoice creation and version when the caller fails. Consultation fee is not included in MR total.
Duplicate MR creation demonstrates no duplicate invoice; it does **not** directly invoke the existing-invoice
branch of initializePaymentRecord. Null/unsaved direct method arguments remain service-test work in #22.

Workflow guard callers cover DRAFT/IN_PROGRESS/COMPLETED/LOCKED, invoice missing/UNPAID/PARTIAL/PAID,
empty/lab-only/service-only/both/mixed result states. Real lab/service result creation can auto-complete
MR and Appointment; a still-pending service prevents it; later result edit is blocked after auto-completion.
These probes complement the full Lab/Service contracts; independent integration acceptance remains separate.

## Run from the draft

Use Node >=22 and the #18 setup/verified Java archive. Current isolated Compose project:
`healthcare-contract18-clean-issue19`; DBs CONTRACT18 / healthcare_contract18. Never use application DBs.

```powershell
node scripts/build-medical-record19.mjs
# Follow RUNBOOK.md to prepare source archive/setup if not already available.
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -Project healthcare-contract18-clean-issue19
node scripts/run-medical-record19.mjs java medical-record
node scripts/run-medical-record19.mjs java medical-record-services
node scripts/run-medical-record19.mjs local medical-record
node scripts/run-medical-record19.mjs local medical-record-services
node scripts/compare-medical-record19.mjs medical-record
node scripts/compare-medical-record19.mjs medical-record-services
node scripts/test-report.mjs
node scripts/status-medical-record19.mjs
```

Every run resets/seeds its own target using unchanged #18 code plus the additive fixture,
checks server fixture identity, uses #18's response-only runner and then reads DB after the workflow.
Run Java first. Record each command's exit code: run/compare/status return 1 on failures/pending parity,
not pass. Do not run two suites on the same target concurrently.

Direct Newman after extension seed:

```powershell
node scripts/fixtures-medical-record19.mjs java
npx newman run collections/medical-record.postman_collection.json -e env/java.json
node scripts/fixtures-medical-record19.mjs local
npx newman run collections/medical-record-services.postman_collection.json -e env/local.json
```

After source is available as repository `contract-tests/`, the issue's interface is preserved:
`npx newman run contract-tests/collections/<module>.postman_collection.json -e contract-tests/env/<env>.json`.
Prefer the runner for verified identity, capture provenance, secret-free evidence and DB checks.
No fixture credentials/tokens are checked in. The original #18 scripts, fixture and normalization file remain unchanged.

## Strict comparison and pending work

Use the original #18 comparator with a separate MedicalRecord adapter: only explicitly bound generated IDs,
known LTR-8hex/service 10-character UUID-prefix codes, owner-bound MR-code, and per-case time fields
are projected. IDs must remain JSON numbers; version, amount, state, clinical text/null/keys, list order,
headers, raw text bytes/charset and fractional precision stay significant. Harness mutations verify those limits.
Laravel route-not-found JSON is classified as pending implementation while remaining a failed comparison;
business 404 and unexpected 500 are not relabelled as pending routes.

PHP in the current branch lacks MedicalRecord routes and the supporting caller implementations.
Expected Java responses are kept; actual PHP route 404, anonymous 401 and DB fixture-only matches are reported.
No PHP implementation acceptance, MySQL guarded-update or real lock/concurrency success is claimed.
Direct null/unsaved service methods, independent lock lifetime, sync/payment races and #48 concurrency
remain implementation/integration acceptance. Java live pass is separate from all of those.
PHP unit/Pint/PHPStan for these modules are N/A here: no PHP files changed and the modules are absent.

At the end, stop only this Compose project with `down --remove-orphans`, keep volumes, and stop only
the verified baseline Java PID/config on port 18019. No unrelated Java/container is stopped.

Current full replay, corrections and acceptance limits: [FINAL_REVIEW19](evidence/issue19-completion/FINAL_REVIEW19.md).

Final review explicitly whitelists generated MedicalService `data.updatedAt` in Billing create probes;
price/version/null/header checks remain exact. See the final review for fresh capture dates.
