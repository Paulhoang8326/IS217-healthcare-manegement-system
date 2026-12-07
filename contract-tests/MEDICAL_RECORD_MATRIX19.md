# Issue #19 — MedicalRecord / Billing / Workflow matrix

Baseline `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`. Six primary endpoints EP-161..EP-166; supporting requests exercise actual service callers only.

| Endpoint | Method/path | Implementation | Case IDs |
|---|---|---|---|
| EP-161 | POST `/api/medical-records/from-appointment/{appointmentId}` | #39 | MR19-161-role-ADMIN, MR19-161-role-DOCTOR, MR19-161-role-PATIENT, MR19-161-role-RECEPTIONIST, MR19-161-role-TECHNICIAN, MR19-161-role-PHARMACIST, MR19-161-role-ACCOUNTANT, MR19-161-anonymous, MR19-161-required, MR19-161-malformed, MR19-161-wrong-type, MR19-161-array-body, MR19-161-diagnosis-long, MR19-161-blank, MR19-161-parse--api-medical-records-from-appointment-not-id, MR19-161-state, MR19-161-duplicate, MR19-161-other-doctor, MR19-161-create-doctor, MR19-161-create-admin, MR19-161-create-repeat |
| EP-162 | GET `/api/medical-records/{id}` | #39 | MR19-162-role-ADMIN, MR19-162-role-DOCTOR, MR19-162-role-PATIENT, MR19-162-role-RECEPTIONIST, MR19-162-role-TECHNICIAN, MR19-162-role-PHARMACIST, MR19-162-role-ACCOUNTANT, MR19-162-anonymous, MR19-162-parse--api-medical-records-not-id, MR19-162-patient-cross-owner, MR19-162-doctor-cross-owner, MR19-162-version-read-after-update |
| EP-163 | GET `/api/medical-records` | #39 | MR19-163-role-ADMIN, MR19-163-role-DOCTOR, MR19-163-role-PATIENT, MR19-163-role-RECEPTIONIST, MR19-163-role-TECHNICIAN, MR19-163-role-PHARMACIST, MR19-163-role-ACCOUNTANT, MR19-163-anonymous, MR19-163-parse--api-medical-records-date, MR19-163-parse--api-medical-records-status, MR19-163-parse--api-medical-records-doctorId, MR19-163-patient-scoped, MR19-163-patient-filter-denied, MR19-163-filter-date-boundaries, MR19-163-filter-doctor, MR19-163-filter-AND, MR19-163-filter-empty, MR19-163-combined, MR19-163-doctor-can-list-other-doctor |
| EP-164 | PUT `/api/medical-records/{id}` | #39 | MR19-164-role-ADMIN, MR19-164-role-DOCTOR, MR19-164-role-PATIENT, MR19-164-role-RECEPTIONIST, MR19-164-role-TECHNICIAN, MR19-164-role-PHARMACIST, MR19-164-role-ACCOUNTANT, MR19-164-anonymous, MR19-164-required, MR19-164-malformed, MR19-164-wrong-type, MR19-164-array-body, MR19-164-diagnosis-long, MR19-164-enum-invalid, MR19-164-other-owner-before-version, MR19-164-locked-before-version, MR19-164-stale--1, MR19-164-stale-1, MR19-164-stale-99, MR19-164-edit-with-pending-request, MR19-164-stale-after-success, MR19-164-null-noop, MR19-164-auto-complete-draft, MR19-164-auto-complete-inprogress, MR19-164-auto-complete-missing-invoice, MR19-164-completed-editable, MR19-164-edit-after-lock |
| EP-165 | POST `/api/medical-records/{id}/complete` | #39 | MR19-165-role-ADMIN, MR19-165-role-DOCTOR, MR19-165-role-PATIENT, MR19-165-role-RECEPTIONIST, MR19-165-role-TECHNICIAN, MR19-165-role-PHARMACIST, MR19-165-role-ACCOUNTANT, MR19-165-anonymous, MR19-165-state-completeCompleted, MR19-165-state-completeLocked, MR19-165-state-completeLabPending, MR19-165-state-completeServicePending, MR19-165-state-completeMixed, MR19-165-complete-completeDraftEmpty, MR19-165-complete-completeProgressEmpty, MR19-165-complete-completeAptAlreadyDone, MR19-165-complete-completeLabDone, MR19-165-complete-completeServiceDone, MR19-165-complete-completeBothDone |
| EP-166 | POST `/api/medical-records/{id}/lock` | #39 | MR19-166-role-ADMIN, MR19-166-role-DOCTOR, MR19-166-role-PATIENT, MR19-166-role-RECEPTIONIST, MR19-166-role-TECHNICIAN, MR19-166-role-PHARMACIST, MR19-166-role-ACCOUNTANT, MR19-166-anonymous, MR19-166-state-lockDraft, MR19-166-state-lockProgress, MR19-166-state-lockLocked, MR19-166-lock-completed, MR19-166-lock-repeat |

Supporting Billing/Workflow cases (#22/#23):
- `MR19-SVC-can-create-DRAFT`: POST `/api/lab-test-requests` (expected 200; implementation #23).
- `MR19-SVC-can-create-IN_PROGRESS`: POST `/api/lab-test-requests` (expected 400; implementation #23).
- `MR19-SVC-can-create-COMPLETED`: POST `/api/lab-test-requests` (expected 400; implementation #23).
- `MR19-SVC-can-create-LOCKED`: POST `/api/lab-test-requests` (expected 400; implementation #23).
- `MR19-SVC-can-update-Draft`: PUT `/api/lab-test-requests/{{mReq_statusDraft_lab}}/status` (expected 400; implementation #23).
- `MR19-SVC-can-update-Unpaid`: PUT `/api/lab-test-requests/{{mReq_statusUnpaid_lab}}/status` (expected 400; implementation #23).
- `MR19-SVC-can-update-Partial`: PUT `/api/lab-test-requests/{{mReq_statusPartial_lab}}/status` (expected 400; implementation #23).
- `MR19-SVC-can-update-Missing`: PUT `/api/lab-test-requests/{{mReq_statusMissing_lab}}/status` (expected 404; implementation #23).
- `MR19-SVC-can-update-Completed`: PUT `/api/lab-test-requests/{{mReq_statusCompleted_lab}}/status` (expected 400; implementation #23).
- `MR19-SVC-can-update-Locked`: PUT `/api/lab-test-requests/{{mReq_statusLocked_lab}}/status` (expected 400; implementation #23).
- `MR19-SVC-can-update-Paid`: PUT `/api/lab-test-requests/{{mReq_statusPaid_lab}}/status` (expected 200; implementation #23).
- `MR19-SVC-bill-lab-billingZero`: POST `/api/lab-test-requests` (expected 200; implementation #22).
- `MR19-SVC-bill-service-billingZero`: POST `/api/medical-service-requests` (expected 200; implementation #22).
- `MR19-SVC-read-billingZero-billing-total`: GET `/api/medical-records/{{mMR_billingZero}}` (expected 200; implementation #23).
- `MR19-SVC-bill-lab-billingPartial`: POST `/api/lab-test-requests` (expected 200; implementation #22).
- `MR19-SVC-bill-service-billingPartial`: POST `/api/medical-service-requests` (expected 200; implementation #22).
- `MR19-SVC-read-billingPartial-billing-total`: GET `/api/medical-records/{{mMR_billingPartial}}` (expected 200; implementation #23).
- `MR19-SVC-bill-lab-billingExact`: POST `/api/lab-test-requests` (expected 200; implementation #22).
- `MR19-SVC-bill-service-billingExact`: POST `/api/medical-service-requests` (expected 200; implementation #22).
- `MR19-SVC-read-billingExact-billing-total`: GET `/api/medical-records/{{mMR_billingExact}}` (expected 200; implementation #23).
- `MR19-SVC-bill-lab-billingOver`: POST `/api/lab-test-requests` (expected 200; implementation #22).
- `MR19-SVC-bill-service-billingOver`: POST `/api/medical-service-requests` (expected 200; implementation #22).
- `MR19-SVC-read-billingOver-billing-total`: GET `/api/medical-records/{{mMR_billingOver}}` (expected 200; implementation #23).
- `MR19-SVC-bill-lab-billingMissingInvoice`: POST `/api/lab-test-requests` (expected 200; implementation #22).
- `MR19-SVC-bill-service-billingMissingInvoice`: POST `/api/medical-service-requests` (expected 200; implementation #22).
- `MR19-SVC-read-billingMissingInvoice-billing-total`: GET `/api/medical-records/{{mMR_billingMissingInvoice}}` (expected 200; implementation #23).
- `MR19-SVC-bill-snapshot-statuses`: POST `/api/lab-test-requests` (expected 200; implementation #22).
- `MR19-SVC-read-billingMixed-all-status-snapshot-sum`: GET `/api/medical-records/{{mMR_billingMixed}}` (expected 200; implementation #23).
- `MR19-SVC-bill-rollback-missing-item`: POST `/api/lab-test-requests` (expected 404; implementation #22).
- `MR19-SVC-bill-rollback-after-sync`: POST `/api/payment-records/medical-records/{{mMR_billingRollback}}/cash` (expected 400; implementation #22).
- `MR19-SVC-bill-rollback-created-invoice`: POST `/api/payment-records/medical-records/{{mMR_billingZeroMissing}}/cash` (expected 400; implementation #22).
- `MR19-SVC-bill-zero-even-received`: PUT `/api/lab-test-requests/{{mReq_billingZeroTotal_lab}}/status` (expected 200; implementation #22).
- `MR19-SVC-bill-paid-noop`: PUT `/api/lab-test-requests/{{mReq_statusPaid_lab}}/status` (expected 200; implementation #23).
- `MR19-SVC-cash-pay-after-billing`: POST `/api/payment-records/medical-records/{{mMR_billingZero}}/cash` (expected 200; implementation #22).
- `MR19-SVC-read-billingZero-paid-state`: GET `/api/medical-records/{{mMR_billingZero}}` (expected 200; implementation #23).
- `MR19-SVC-result-resultAutoLab`: POST `/api/lab-test-requests/{{mReq_resultAutoLab_lab}}/results` (expected 200; implementation #23).
- `MR19-SVC-read-resultAutoLab-auto-state`: GET `/api/medical-records/{{mMR_resultAutoLab}}` (expected 200; implementation #23).
- `MR19-SVC-result-edit-after-auto-resultAutoLab`: PUT `/api/lab-test-results/{{mCreatedResult_resultAutoLab}}` (expected 400; implementation #23).
- `MR19-SVC-result-resultAutoMixed`: POST `/api/lab-test-requests/{{mReq_resultAutoMixed_lab}}/results` (expected 200; implementation #23).
- `MR19-SVC-read-resultAutoMixed-auto-state`: GET `/api/medical-records/{{mMR_resultAutoMixed}}` (expected 200; implementation #23).
- `MR19-SVC-result-edit-after-auto-resultAutoMixed`: PUT `/api/lab-test-results/{{mCreatedResult_resultAutoMixed}}` (expected 400; implementation #23).
- `MR19-SVC-result-resultStillPending`: POST `/api/lab-test-requests/{{mReq_resultStillPending_lab}}/results` (expected 200; implementation #23).
- `MR19-SVC-read-resultStillPending-auto-state`: GET `/api/medical-records/{{mMR_resultStillPending}}` (expected 200; implementation #23).
- `MR19-SVC-service-result-auto`: POST `/api/medical-service-requests/{{mReq_resultAutoService_service}}/results` (expected 200; implementation #23).
- `MR19-SVC-read-resultAutoService-auto-state`: GET `/api/medical-records/{{mMR_resultAutoService}}` (expected 200; implementation #23).

Service-only null/unsaved argument branches, independent transaction lock scope and race acceptance are tracked separately; no fake HTTP endpoint is added.
