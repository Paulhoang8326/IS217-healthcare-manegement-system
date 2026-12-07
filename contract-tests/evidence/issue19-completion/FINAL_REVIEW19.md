# Final review — Issue #19

Completed 2026-12-03T09:11:36.717Z (UTC). Full fresh replay: **20 suite/target runs**, Java before PHP for all ten collections.

**49/49 endpoints, 1018 cases, 3571 Java assertions, 246 independent DB checks, 12 PDF byte/header checks, 12 filesystem checks**. All Java gates pass. Harness **89/89** passes. PHP parity: **false**.

## Corrections made in this review

- Added Scheduling today-inclusive create, inactive doctor/account reactivation, accountId fallback create/update; fixture proves accountId does not collide with a doctorId; DB verifies side effects and versions.
- Added explicit generated MedicalService updatedAt projection for Billing caller probes; no money/null/version/header relaxation.
- Lab independent PDF gate now checks exact Content-Type and filename as well as bytes/SHA-256; identical wrong headers cannot pass via stored flags.
- Scheduling and MedicalRecord DB evidence now binds collection/fixture hashes and exact seeded aliases to the corresponding HTTP run; checkedAt must fall inside its actual child-process window.
- All-part audit recompiles every collection script, checks every assertion executed, all 49 method/path/auth policies against pinned inventory, unique role matrices, hashes/provenance/time order, underlying DB/PDF/reference facts and freshly recomputed comparisons.
- Updated per-part status progress to 49/49 instead of stale partial-stage remaining counts; complete actual process exits and fresh capture dates retained.

## Issue specification → executable cases

| Requirement | Verified case IDs |
|---|---|
| Scheduling filters and final sorting | SA19-148-filter-order, SA19-148-filter-range, SA19-148-filter-combined, SA19-148-filter-contradictory |
| Scheduling create/update, doctor/room conflicts and inclusive date | SA19-146-create, SA19-150-update, SA19-146-doctor-conflict, SA19-146-room-conflict, SA19-146-today-inclusive |
| Scheduling inactive/account fallback side effects | SA19-146-inactive-doctor-reactivates, SA19-146-account-id-fallback, SA19-150-update-account-id-fallback |
| DELETE actual 400 and Excel/capacity CHECK/rollback | SA19-151-delete-existing, SA19-147-import-header-only, SA19-147-import-excel-date-capacity-zero, SA19-147-import-dmy-capacity-zero, SA19-147-import-rollback |
| Appointment online/walk-in/capacity/fee snapshots | SA19-152-online, SA19-153-walk-in, SA19-152-full, SA19-153-full, SA19-154-snapshot, SA19-152-foreign-specialty-fee |
| Appointment list and check-in/start/cancel | SA19-155-filter-and, SA19-156-check-in, SA19-157-start, SA19-158-cancel-online |
| Manual vs webhook expiry and APT/DK/MR/PR dispatch | SA19-159-pay-manualExpired, SA19-160-expired, SA19-160-pay-apt, SA19-160-pay-dk, SA19-160-dispatch-pay-MR, SA19-160-dispatch-pay-PR |
| MedicalRecord authority/ownership distinction | MR19-162-patient-cross-owner, MR19-163-patient-filter-denied, MR19-163-doctor-can-list-other-doctor |
| MedicalRecord stale version/COMPLETED editable/auto-complete | MR19-164-stale-1, MR19-164-stale-after-success, MR19-164-completed-editable, MR19-164-auto-complete-draft |
| Billing initialize/sync and real workflow callers | MR19-161-create-doctor, MR19-SVC-read-billingMixed-all-status-snapshot-sum, MR19-SVC-cash-pay-after-billing, MR19-SVC-read-resultAutoLab-auto-state, MR19-SVC-read-resultAutoService-auto-state |
| Lab Page branches/paid visibility/snapshot | LAB19-168-filter-global, LAB19-168-filter-global-status, LAB19-168-filter-mr, LAB19-168-filter-mr-status, LAB19-169-snapshot |
| Lab status/duplicate409/after auto-completion | LAB19-170-collect, LAB19-172-duplicate-409, LAB19-176-edit-after-auto, LAB19-172-replay-after-auto-state-before-duplicate |
| MedicalService Page/snapshot/inactive/duplicate400 | SVC19-178-filter-global, SVC19-178-filter-global-status, SVC19-178-filter-mr, SVC19-178-filter-mr-status, SVC19-177-inactive-service-rejected, SVC19-181-duplicate-400, SVC19-185-edit-after-auto |
| Lab PDF bytes/headers/missing404/overwrite | LAB19-175-missing-file-empty-404, LAB19-175-download-existing, LAB19-175-download-overwritten, LAB19-175-denied-upload-preserves-bytes |
| MedicalService PDF bytes/headers/missing404/overwrite | SVC19-184-missing-file-empty-404, SVC19-184-download-existing, SVC19-184-download-overwritten, SVC19-184-denied-upload-preserves-bytes |
| Admission transitions/current price/days/no added ownership-conclusion | ADM19-189-create-flow, ADM19-190-PENDING-to-ADMITTED, ADM19-190-ADMITTED-to-DISCHARGED, ADM19-190-flow-discharge-current-price-leap-two-days |
| Admission NURSE and vital state guards | ADM19-192-nurse-create, ADM19-193-edit-state-PENDING, ADM19-193-edit-state-CANCELLED, ADM19-193-edit-state-DISCHARGED |
| Revenue inclusive dates/SUCCESS-only/group order/filter/quantity expense | REV19-194-month, REV19-194-first-day, REV19-194-last-day, REV19-194-default-from-with-explicit-to, REV19-194-gateway-trim, REV19-194-after-quantity-change-filtered |

## Scope and unresolved acceptance

- Contract preparation and all requested endpoint groups are covered. Java quirks remain expected: DELETE 400, import CHECK capacity 0, role/ownership differences, 409 vs400 duplicates and schema-limited null branches.
- PHP failures stay failures/pending. A matching unchanged fixture is not proof of a PHP guard/rollback implementation.
- MySQL race/lock/expiry integration #14/#48 is separate and reuses these expected contracts. No source/schema/permissions are changed to fabricate success.
- No remote issue state changed. Main remains e186612; source/evidence staged on feat/19-contract-test; no commit/push/PR.

[All-part endpoint audit](STATUS.md) · [Raw final process exits](final-review19-exits.json) · [Final review JSON](final-review19.json)
