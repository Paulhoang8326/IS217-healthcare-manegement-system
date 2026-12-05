# Issue #19 — 49-endpoint contract preparation audit

Audited 2026-12-03T09:11:36.677Z (UTC), Java `b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8`.

**49/49 primary endpoints prepared**, EP-146..EP-194, unique with success/negative/role coverage or an explicit Java no-success quirk. **1018 cases (968 primary; 50 supporting), 3571 Java assertions passed**.

Independent Java DB checks: 246; expected PDF byte/hash checks: 12; filesystem checks: 12. Each live capture is checked against current source hashes, every declared assertion/case, exact fixture/DB bindings, raw PDF/reference payloads, independently recomputed comparisons and pinned endpoint/auth annotations. See FINAL_REVIEW19.md for final batch dates.

| Part | Primary endpoints | Cases | Java assertions | PHP failed assertions | Evidence |
|---|---:|---:|---:|---:|---|
| Scheduling/Appointment | 15 | 279 | 937 | 45 | [run](../../evidence/issue19/STATUS.md) |
| MedicalRecord/Billing/Workflow | 6 | 156 | 591 | 490 | [run](../../evidence/issue19-medical-record/STATUS.md) |
| Lab/PDF | 10 | 178 | 608 | 508 | [run](../../evidence/issue19-lab/STATUS.md) |
| MedicalService/PDF | 9 | 171 | 588 | 493 | [run](../../evidence/issue19-service/STATUS.md) |
| Admission | 8 | 187 | 672 | 567 | [run](../../evidence/issue19-admission/STATUS.md) |
| Revenue/Report | 1 | 47 | 175 | 137 | [run](../../evidence/issue19-revenue/STATUS.md) |

**Preparation complete; PHP parity is false.** All PHP failures remain visible; no expected response was changed to match missing/different implementations. Unchanged fixture DB values do not prove PHP guard/rollback/integration behavior.

## Criteria disposition

- [x] All 49 endpoints have executable success/negative/role contracts and state cases where relevant; no duplicate primary counting of supporting APIs.
- [x] Pinned Java baseline verified before treating expected as accepted; current PHP missing routes/behavior remain pending/mismatches.
- [x] Existing #18 runner/env/fixture reset framework reused; 77 original #18 files preserved in delivery audit.
- [x] Endpoint → cases → implementation issue matrices linked below, with all-part evidence and exact current collection hashes.
- [ ] PHP parity after GĐ2 implementation and MySQL concurrency/lifecycle/expiry acceptance #14/#48. These retain the prepared expected contracts.
- [ ] Remote issue closure/checkbox changes are not performed by this task.

## Java quirks and unreachable states

- EP-160 is a public webhook with API-key validation rather than a JWT-role matrix; its anonymous/missing/bad-secret and valid-header paths are covered.
- EP-151 DELETE has no success in the pinned Java service: existing schedule throws Business 400; contract does not invent 204.
- Import valid data encounters CHECK capacity 0; header/blank-row success and original runtime limits remain documented in the Scheduling/Appointment evidence.
- MedicalRecord, Lab, MedicalService, Admission and Revenue quirks/schema-limited branches remain in their part-specific documents and reports. No constraints/source/permissions were changed to manufacture acceptance.

## Primary endpoint map

| Endpoint | Method/path | Implementation | Cases | Roles/anon | Success | Matrix |
|---|---|---|---:|---:|---|---|
| EP-146 | POST `/api/doctor-schedules` | #11 | 24 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-147 | POST `/api/doctor-schedules/import` | #11 | 24 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-148 | GET `/api/doctor-schedules` | #11 | 16 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-149 | GET `/api/doctor-schedules/{id}` | #11 | 13 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-150 | PUT `/api/doctor-schedules/{id}` | #11 | 23 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-151 | DELETE `/api/doctor-schedules/{id}` | #11 | 9 | 8 | Java 400 quirk | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-152 | POST `/api/appointments` | #12 | 24 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-153 | POST `/api/appointments/walk-in` | #12 | 29 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-154 | GET `/api/appointments/{id}` | #12 | 10 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-155 | GET `/api/appointments` | #12 | 15 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-156 | POST `/api/appointments/{id}/check-in` | #12 | 10 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-157 | POST `/api/appointments/{id}/start` | #12 | 11 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-158 | POST `/api/appointments/{id}/cancel` | #12 | 16 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-159 | POST `/api/appointments/{id}/confirm-payment-manual` | #13 | 19 | 8 | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-160 | POST `/api/appointments/sepay/webhook` | #13 | 36 | public/API key | yes | [matrix](../../SCHEDULING_APPOINTMENT_MATRIX.md) |
| EP-161 | POST `/api/medical-records/from-appointment/{appointmentId}` | #39 | 21 | 8 | yes | [matrix](../../MEDICAL_RECORD_MATRIX19.md) |
| EP-162 | GET `/api/medical-records/{id}` | #39 | 12 | 8 | yes | [matrix](../../MEDICAL_RECORD_MATRIX19.md) |
| EP-163 | GET `/api/medical-records` | #39 | 19 | 8 | yes | [matrix](../../MEDICAL_RECORD_MATRIX19.md) |
| EP-164 | PUT `/api/medical-records/{id}` | #39 | 27 | 8 | yes | [matrix](../../MEDICAL_RECORD_MATRIX19.md) |
| EP-165 | POST `/api/medical-records/{id}/complete` | #39 | 19 | 8 | yes | [matrix](../../MEDICAL_RECORD_MATRIX19.md) |
| EP-166 | POST `/api/medical-records/{id}/lock` | #39 | 13 | 8 | yes | [matrix](../../MEDICAL_RECORD_MATRIX19.md) |
| EP-167 | POST `/api/lab-test-requests` | #40 | 22 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-168 | GET `/api/lab-test-requests` | #40 | 23 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-169 | GET `/api/lab-test-requests/{id}` | #40 | 11 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-170 | PUT `/api/lab-test-requests/{id}/status` | #40 | 24 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-171 | GET `/api/lab-test-requests/medical-record/{medRecordId}` | #40 | 10 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-172 | POST `/api/lab-test-requests/{requestId}/results` | #40 | 25 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-173 | GET `/api/lab-test-requests/{requestId}/results` | #40 | 12 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-174 | POST `/api/lab-test-requests/{requestId}/upload-pdf` | #40 | 15 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-175 | GET `/api/lab-test-requests/{requestId}/download-pdf` | #40 | 16 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-176 | PUT `/api/lab-test-results/{id}` | #40 | 20 | 8 | yes | [matrix](../../LAB_MATRIX19.md) |
| EP-177 | POST `/api/medical-service-requests` | #41 | 23 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-178 | GET `/api/medical-service-requests` | #41 | 23 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-179 | GET `/api/medical-service-requests/{id}` | #41 | 11 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-180 | PUT `/api/medical-service-requests/{id}/status` | #41 | 24 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-181 | POST `/api/medical-service-requests/{requestId}/results` | #41 | 25 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-182 | GET `/api/medical-service-requests/{requestId}/results` | #41 | 13 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-183 | POST `/api/medical-service-requests/{requestId}/upload-pdf` | #41 | 15 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-184 | GET `/api/medical-service-requests/{requestId}/download-pdf` | #41 | 16 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-185 | PUT `/api/medical-service-results/{id}` | #41 | 21 | 8 | yes | [matrix](../../SERVICE_MATRIX19.md) |
| EP-186 | GET `/api/admission-requests` | #42 | 11 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-187 | GET `/api/admission-requests/{id}` | #42 | 14 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-188 | GET `/api/patients/{patientId}/admissions` | #42 | 12 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-189 | POST `/api/admission-requests` | #42 | 32 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-190 | PUT `/api/admission-requests/{id}/status` | #42 | 48 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-191 | GET `/api/admission-requests/{admissionId}/records` | #42 | 17 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-192 | POST `/api/admission-requests/{admissionId}/records` | #42 | 25 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-193 | PUT `/api/admission-records/{id}` | #42 | 24 | 9 | yes | [matrix](../../ADMISSION_MATRIX19.md) |
| EP-194 | GET `/api/reports/revenue` | #45 | 46 | 8 | yes | [matrix](../../REVENUE_MATRIX19.md) |

Main stays e186612; draft source/evidence staged on feat/19-contract-test. No commit, push, PR, backend/frontend/Java or original #18 framework changes.
