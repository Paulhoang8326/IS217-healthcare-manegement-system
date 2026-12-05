# Issue #19 — Revenue/Report endpoint matrix

Java b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8; one primary endpoint EP-194; supporting quantity change separate.

| Endpoint | Method/path | Implementation | Primary | Case IDs |
|---|---|---|---|---|
| EP-194 | GET `/api/reports/revenue` | #45 | true | REV19-194-role-ADMIN, REV19-194-role-DOCTOR, REV19-194-role-PATIENT, REV19-194-role-RECEPTIONIST, REV19-194-role-TECHNICIAN, REV19-194-role-PHARMACIST, REV19-194-role-ACCOUNTANT, REV19-194-anonymous, REV19-194-reversed-interval, REV19-194-bad-from, REV19-194-bad-to, REV19-194-wrong-date-format, REV19-194-bad-owner, REV19-194-lower-owner, REV19-194-month, REV19-194-default-from-with-explicit-to, REV19-194-default-to-with-explicit-from, REV19-194-all-defaults, REV19-194-empty-dates-default, REV19-194-empty-owner, REV19-194-empty-gateway, REV19-194-blank-gateway, REV19-194-gateway-case, REV19-194-gateway-trim, REV19-194-gateway-zeta, REV19-194-gateway-no-match-expense-retained, REV19-194-owner-APPOINTMENT, REV19-194-owner-MEDICAL_RECORD, REV19-194-owner-PRESCRIPTION, REV19-194-gateway-owner-appointment, REV19-194-gateway-owner-medical, REV19-194-gateway-owner-prescription, REV19-194-gateway-owner-no-match, REV19-194-first-day, REV19-194-last-day, REV19-194-two-days, REV19-194-lower-bound-before-and-first, REV19-194-upper-bound-next-day-included, REV19-194-expense-only, REV19-194-null-import-price-only, REV19-194-zero-quantity-no-revenue, REV19-194-revenue-zero-cost-lot, REV19-194-no-data, REV19-194-unknown-query-ignored, REV19-194-after-quantity-change, REV19-194-after-quantity-change-filtered |
| EP-064 | PUT `/api/medicine-lots/{id}` | #28 | false | REV19-064-reduce-current-quantity |

Exact expected reports/statuses, query parameters and UTC date anchor: revenue-cases19.json.
