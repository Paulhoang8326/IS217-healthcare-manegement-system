# Issue #19 — Revenue/Report execution

Assembled 2026-12-03T09:11:32.723Z (UTC). Java pin `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`; default-date anchor 2026-12-03 UTC.

**1 primary endpoint, 47 cases (46 primary + one supporting MedicineLot call)**. Aggregate **49/49 primary endpoint contracts prepared**; no primary endpoint remains. PHP parity/integration acceptance is still pending.

| Target | Cases | Assertions | Failed | Runtime failures | DB matches | Exact report reference |
|---|---:|---:|---:|---:|---:|---:|
| java | 47 | 175 | 0 | 0 | 30/30 | 34/34 |
| local | 47 | 175 | 137 | 137 | 25/28 | 0/34 |

Harness **89 tests / 0 failures**. Java verified **true**. PHP parity **false**. Both captures are complete live HTTP with zero transport errors/redactions.

Strict mismatches: 47/47; 45 Report #45 missing-route cases, 1 supporting #28 missing route, 1 header-only.
- Unchanged fixture rows/full DB hashes on PHP do not establish implementation acceptance; the missing supporting mutation leaves quantity 10 and fails its expected 3.

## Verified against Java

- [x] ADMIN/ACCOUNTANT and all seven-role/anonymous paths; exact unwrapped DTO, numeric money/counts, dates, fields and three ordered breakdown lists.
- [x] Inclusive day/month bounds, last microsecond included, next-day midnight excluded; explicit toDate without fromDate and UTC defaults/empty query dates.
- [x] SUCCESS-only; FAILED/PENDING excluded; transaction amount rather than invoice total, positive out transfer preserved because source does not filter direction.
- [x] Gateway case/trim/blank/unknown; stored padded gateway remains a distinct padded uppercase group; three owner types and combined filters.
- [x] LinkedHashMap encounter ordering preserved; dates ascending, gaps omitted, no invented zero buckets or alphabetical sorting.
- [x] Expense includes inactive/expired lots; null import price skipped, zero quantity/price, no-data/expense-only and gateway/owner independence.
- [x] Actual supporting MedicineLot update changes quantity 10 -> 3; expense 207.33 -> 119.83, unchanged revenue 112.73; net profit -94.60 -> -7.10.
- [x] Full row/column snapshot hashes of payment_transaction/payment_record/medicine_lot before and after; only the explicit quantity mutation is allowed. Exact integer-cent reference rejects even two equally wrong captures.
- [x] Endpoint → test → #45 matrix; supporting #28 call separate; original #18 framework retained.
- [ ] PHP implementation #45/#28 parity; MySQL integration #14/#48.

## Schema limits and replay integrity

- Oracle CHK_PAYTXN_AMOUNT requires transfer_amount > 0; transfer_amount/gateway and lot quantity are NOT NULL. Null/zero transaction amount, null gateway and null quantity branches cannot be exercised without changing constraints. No constraint is disabled; no fake HTTP acceptance is claimed.
- CHK_PAYRECORD_OWNER allows exactly one owner. Multi-owner precedence/no-owner fallback cannot be fabricated; all three valid owners are tested.
- Null importPrice is allowed and is exercised. A spaces-only stored gateway exercises UNKNOWN without inventing a forbidden null/Oracle empty string.
- The first fixture attempt exposed the positive amount CHECK, was rolled back, and was corrected before the final HTTP replay. Only final complete captures are exported.

Sources/replay/limits: [REVENUE19.md](../../REVENUE19.md). Matrix: [REVENUE_MATRIX19.md](../../REVENUE_MATRIX19.md). All-part audit: [Issue #19 coverage](../issue19-completion/STATUS.md).

Draft source/evidence synchronized into feat/19-contract-test working tree/index; main stays e186612. No commit/push/PR. Private runtime/env/dependencies/raw reports excluded.
