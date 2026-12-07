# Issue #19 — Revenue, import expense and net profit

This extension covers the last primary endpoint EP-194, `GET /api/reports/revenue`, from
[issue #19](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/19),
with implementation [#45](https://github.com/Paulhoang8326/IS217-healthcare-manegement-system/issues/45).
Work stays in `.drafts/issue-19/contract-tests/`; sanitized source/evidence are synchronized
and staged on existing `feat/19-contract-test`. Main/HEAD remain e186612. No commit/push/PR,
backend/frontend/Java/CI change or edit to original #18 framework files.

## Sources and deliverables

Pinned Java: `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`. Existing #18 archive/build/JAR
provenance, Newman runner, private env, loopback identity guard and isolated DB reset are reused.

- [RevenueReportController.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/controller/RevenueReportController.java)
- [RevenueReportServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/RevenueReportServiceImpl.java)
- [PaymentTransactionRepository.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/repository/PaymentTransactionRepository.java)
- [MedicineLotRepository.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/repository/MedicineLotRepository.java)
- [MedicineLotServiceImpl.java](https://github.com/eltuzk/healthcare-management-system/blob/b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8/src/main/java/com/healthcare/backend/service/impl/MedicineLotServiceImpl.java)

- `collections/revenue.postman_collection.json`: **47 cases / 175 assertions**; 46 primary
  cases plus one supporting MedicineLot PUT (#28 / EP-064), not another Revenue endpoint.
- [REVENUE_MATRIX19.md](REVENUE_MATRIX19.md): endpoint → cases → implementation #45/#28.
- [revenue-cases19.json](revenue-cases19.json): exact expected reports/statuses, query values,
  phases and UTC date anchor. Expected reports are never copied from a target response.
- `fixtures/revenue19.mjs`: **21 additive rows / 168 declared values read back** on each
  target after unchanged 105-row #18 seed; no other #19 extension seed dependency.
- `scripts/revenue-expected19.mjs`: independent fixture ledger using integer cents, pinned
  by hand-calculated amounts, date boundaries and ordered groups in harness tests.
- [evidence/issue19-revenue/STATUS.md](evidence/issue19-revenue/STATUS.md): live Java/PHP,
  exact JSON reference gates, full DB snapshot hashes, mismatch/pending and exit codes.
- [evidence/issue19-completion/STATUS.md](evidence/issue19-completion/STATUS.md): all-part
  source/evidence audit of **49/49 primary endpoints**, 1018 cases, 3571 Java assertions.

Preparation is complete. PHP parity and independent MySQL lifecycle/concurrency acceptance
remain pending; no remote issue state/checkbox is changed. The final review replays all ten collections on both targets and independently audits source,
assertions, fixture/DB bindings, raw PDF/reference facts and recomputed comparisons.

## API, date boundaries and authority

ADMIN and ACCOUNTANT succeed; all other original roles are denied, anonymous returns 401.
Successful response is an unwrapped DTO with exact `fromDate`, `toDate`, `totalRevenue`,
`totalExpense`, `netProfit`, `transactionCount`, `revenueByDate`, `revenueByGateway`,
`revenueByOwnerType`; each group has `key`, `totalAmount`, `transactionCount`.
Amounts/counts remain JSON numbers, lists ordered, dates ISO without timezone.
No chart, export endpoint, body validation or ownership rule is added.

Date bounds include the whole from/to days: >= from 00:00 and < to+1 day 00:00. The ledger
has distinct transactions just before May 1, at May 1 00:00, at May 31 23:59:59.999999 and at
June 1 00:00. The last microsecond is included and June 1 excluded for May; extending to June 1
includes it. Same-day, first/last day, toDate-only, fromDate-only, all defaults and empty date
parameters are checked. Default fromDate is day 1 of the resolved toDate month; default toDate
is Java's UTC LocalDate.now under the existing test launch option.

Builder/seed/capture use one explicit UTC anchor; stale anchors or a date rollover require
rebuild/replay, not response normalization. Reversed interval is exact Business 400
`fromDate must be before or equal to toDate`; malformed dates/enum are generic 500 from query
conversion, not JSON-body 400. Unknown page/size/status/sort do not add undeclared behavior.

## Revenue filters, sums and group ordering

Only SUCCESS transactions count; FAILED/PENDING controls remain in DB and are excluded.
Totals use transferAmount, not invoice totalPrice or receivedAmount. Three owners are tested,
including a successful transaction attached to an unpaid invoice. A positive `out` transfer is
included because this source query filters SUCCESS/date/gateway, not transfer direction.

Query gateway is trimmed and compared case-insensitively; blank query disables filtering.
Stored gateway padding is not trimmed: ` cash ` becomes the distinct group ` CASH `, and
does not match trimmed CASH filtering. Stored spaces-only gateway becomes UNKNOWN.
Owner filters and combined gateway/owner filters affect revenue only. No-match gateway returns
zero revenue/empty groups while retaining expense.

Transactions are inserted out of timestamp order to exercise repository sorting. Group order
is encounter order, not alphabetic: full-month gateways are **ZETA, CASH, UNKNOWN, ` CASH `,
ALPHA**; owners are **PRESCRIPTION, APPOINTMENT, MEDICAL_RECORD**. Dates ascend, missing days
are omitted, and arrays are never reordered by the comparator.

Hand-calculated full month: **8 successful transactions, revenue 112.73**, expense **207.33**,
net profit **-94.60**. For CASH, revenue is **30.23 / 2 transactions**, not the padded CASH group.
First day: revenue 10.31, expense 20.02. Last day: revenue 44.60, expense 60.06. These fixed
proofs prevent the reference generator from silently adapting to a wrong implementation.

## Current quantity, read-only snapshots and schema limits

Expense uses every lot imported within the inclusive date range, even inactive/expired lots;
it ignores null importPrice, counts zero quantity/price as zero, and ignores gateway/owner.
The real supporting MedicineLot API reduces quantity **10→3** at unchanged import price/date.
Revenue remains **112.73**, expense becomes **119.83**, net profit **-7.10**. A filtered report
still retains this expense. This proves use of current quantity; it does not claim a dispense
workflow/concurrency integration run from another module.

The runner snapshots all rows/columns in payment_transaction, payment_record and medicine_lot
before/after HTTP. Temporal columns are formatted in SQL to preserve full DB precision in hashes.
Only quantity on the one explicitly managed synthetic lot may differ. Declared fixture values
are also read back, including six-digit transaction fractions and exact amounts; SQL aggregate
controls verify eight SUCCESS rows and total expense. No report mutation is invented or hidden.
An independent lossless JSON gate checks 34 report responses against the integer-cent ledger;
two identically corrupt target responses still fail expected reference.

Verified Oracle constraints limit some source branches:

- `CHK_PAYTXN_AMOUNT` requires transfer_amount >0; amount/gateway are NOT NULL. A zero amount
  failed the initial fixture attempt and was removed before final HTTP replay. No zero/null
  transaction or null/Oracle empty-string gateway acceptance is claimed.
- MedicineLot quantity is NOT NULL; importPrice is nullable and that skipped-row path is tested.
- `CHK_PAYRECORD_OWNER` permits exactly one invoice owner. Multi-owner precedence and no-owner
  fallback cannot be seeded without weakening schema. All valid owner types are covered.

Source: RevenueReportServiceImpl sum/group/owner helpers and entity nullable declarations,
plus live USER_TAB_COLUMNS/USER_CONSTRAINTS evidence in Java state readback.
`// QUIRK-NEW` at the fixture ledger records the positive amount CHECK. No constraint is disabled,
no Java fix is made, and inaccessible branches are not relabeled as passed HTTP cases.

## Replay and acceptance

Use existing #18 setup/runbook for project `healthcare-contract18-clean-issue19`, Oracle
CONTRACT18 / MySQL healthcare_contract18, loopback Java 18019 / PHP 18018. Never target an
application DB. From the draft, run sequentially:

```powershell
node scripts/build-revenue19.mjs
node scripts/run-revenue19.mjs java
node scripts/run-revenue19.mjs local
node scripts/test-report.mjs
node scripts/status-revenue19.mjs
node scripts/aggregate-issue19.mjs
```

Each target resets only its fixed isolated database. Java runs first. Preserve actual child
process exits in `reports/revenue-local-exit19.json`; exported evidence contains the initial and
final PHP replay exits. Status verifies hashes, complete case IDs, provenance, zero redactions/
transport errors, stable UTC anchor and passing harness. Status exits 1 while PHP parity fails;
the aggregate command succeeds for preparation audit and separately records parity false.

Java final: **175/175 assertions, 30/30 DB checks, 34/34 lossless expected-report checks**.
Harness: **89/89 tests**. PHP completes 47 responses with **137 assertion failures**, 45 missing
Report routes, one missing supporting MedicineLot route and one anonymous header-only mismatch.
Fixture matches (25/28 DB checks) do not prove implemented guards or report logic.
Both targets have zero transport errors/redactions. No stub/expected change converts PHP into pass.

This is #19 contract preparation. No PHP module is modified; module PHPUnit/Pint/PHPStan checks
in implementation #45 remain that owner's acceptance. MySQL lifecycle/race acceptance #14/#48
reuses these contracts and is not established by sequential read/report checks.
Stop only the verified draft Java PID/JAR/config/listener and the dedicated Compose project,
including profile java, keeping volumes. Do not commit, push or create a PR.

Current full replay, corrections and acceptance limits: [FINAL_REVIEW19](evidence/issue19-completion/FINAL_REVIEW19.md).
