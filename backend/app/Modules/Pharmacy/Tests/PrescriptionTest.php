<?php

namespace App\Modules\Pharmacy\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\MedicalRecordStatus;
use App\Enums\PaymentStatus;
use App\Models\Account;
use App\Models\Appointment;
use App\Models\MedicalRecord;
use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\Prescription;
use App\Models\PrescriptionDetail;
use App\Models\Role;
use App\Modules\Pharmacy\Repositories\MedicalRecordRepository;
use App\Modules\Pharmacy\Repositories\MedicineLotRepository;
use App\Modules\Pharmacy\Repositories\MedicineRepository;
use App\Modules\Pharmacy\Repositories\PatientRepository;
use App\Modules\Pharmacy\Repositories\PaymentRecordRepository;
use App\Modules\Pharmacy\Repositories\PrescriptionRepository;
use App\Modules\Pharmacy\Services\PrescriptionService;
use App\Shared\Auth\JwtServiceImpl;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Support\JavaDate;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Shared\PersonOneModuleTestCase;

class PrescriptionTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const DB_CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private const FORBIDDEN = 'You do not have permission to perform this action';

    private int $sequence = 1;

    private function createMedicalRecord(?Patient $patient = null, MedicalRecordStatus $status = MedicalRecordStatus::COMPLETED): MedicalRecord
    {
        $seq = $this->sequence++;
        $patient ??= $this->patient;
        $schedule = $this->schedule(['schedule_date' => '2026-11-'.sprintf('%02d', min(28, 17 + ($seq % 10)))]);
        $appointment = Appointment::create([
            'patient_id' => $patient->patient_id,
            'doctor_schedule_id' => $schedule->doctor_schedule_id,
            'fee_id' => $this->fee->fee_id,
            'queue_num' => $seq,
            'appointment_code' => 'APT-PR-'.$seq,
            'status' => AppointmentStatus::COMPLETED,
            'initial_symptoms' => 'Fever',
            'visit_reason' => 'Checkup',
            'fee_name_snapshot' => $this->fee->fee_name,
            'fee_price_snapshot' => $this->fee->price,
        ]);

        return MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $patient->patient_id,
            'initial_diagnosis' => 'Viral fever',
            'status' => $status,
        ]);
    }

    private function createMedicine(string $name, string $price = '10000.00', int $isActive = 1): Medicine
    {
        return Medicine::create([
            'medicine_name' => $name,
            'unit' => 'Viên',
            'is_active' => $isActive,
            'selling_price' => $price,
        ]);
    }

    private function createLot(Medicine $medicine, string $lotNumber, string $expiryDate, int $quantity, int $isActive = 1): MedicineLot
    {
        return MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => $lotNumber,
            'expiry_date' => $expiryDate,
            'quantity' => $quantity,
            'is_active' => $isActive,
        ]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function detailPayload(Medicine $medicine, array $overrides = []): array
    {
        return $overrides + [
            'medicineId' => $medicine->medicine_id,
            'dosage' => '500mg',
            'frequency' => '2 lần/ngày',
            'duration' => '5 ngày',
            'quantity' => 10,
            'instruction' => 'Uống sau ăn',
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $details
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(MedicalRecord $medicalRecord, array $details, array $overrides = []): array
    {
        return $overrides + [
            'medicalRecordId' => $medicalRecord->med_record_id,
            'note' => 'Tái khám sau 5 ngày',
            'details' => $details,
        ];
    }

    /**
     * @return array{Account, Patient, array<string, string>}
     */
    private function createPatientWithAuth(string $email, string $fullName): array
    {
        $role = Role::firstOrCreate(['role_name' => 'PATIENT']);
        $account = Account::create([
            'email' => $email,
            'role_id' => $role->role_id,
        ]);
        $patient = Patient::create([
            'account_id' => $account->account_id,
            'full_name' => $fullName,
        ]);
        $token = app(JwtServiceImpl::class)->generateToken($account->account_id, $account->email, 'PATIENT');

        return [$account, $patient, ['Authorization' => 'Bearer '.$token]];
    }

    public function test_auth_and_role_matrix_including_patient_ownership_and_admin_quirk_01(): void
    {
        [, $patientA, $patientAAuth] = $this->createPatientWithAuth('patient-a@test.local', 'Patient A');
        [, $patientB, $patientBAuth] = $this->createPatientWithAuth('patient-b@test.local', 'Patient B');

        $recordA = $this->createMedicalRecord($patientA);
        $recordB = $this->createMedicalRecord($patientB);
        $medicine = $this->createMedicine('Paracetamol Role Test', '2000.00');
        $this->createLot($medicine, 'LOT-ROLE-1', '2027-06-01', 100);

        // 401: missing & invalid token on all 7 endpoints.
        $this->getJson('/api/prescriptions')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson('/api/prescriptions/1')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson('/api/prescriptions/medical-record/1')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/prescriptions', [])->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->putJson('/api/prescriptions/1', [])->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/prescriptions/1/dispense')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->deleteJson('/api/prescriptions/1')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/prescriptions', ['Authorization' => 'Bearer bad.jwt'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        // POST /api/prescriptions: DOCTOR and ADMIN (QUIRK-01) allowed; others 403.
        $bodyA = $this->payload($recordA, [$this->detailPayload($medicine, ['quantity' => 5])]);
        foreach (['PHARMACIST', 'PATIENT', 'RECEPTIONIST', 'TECHNICIAN', 'ACCOUNTANT'] as $role) {
            $this->postJson('/api/prescriptions', $bodyA, $this->auth($role))
                ->assertForbidden()
                ->assertContent(self::FORBIDDEN);
        }

        $prescriptionAId = $this->postJson('/api/prescriptions', $bodyA, $this->auth('DOCTOR'))
            ->assertCreated()
            ->json('prescriptionId');

        // ADMIN can also create via inherited ROLE_DOCTOR (QUIRK-01).
        $bodyB = $this->payload($recordB, [$this->detailPayload($medicine, ['quantity' => 4])]);
        $prescriptionBId = $this->postJson('/api/prescriptions', $bodyB, $this->auth('ADMIN'))
            ->assertCreated()
            ->json('prescriptionId');

        // PUT /api/prescriptions/{id}: DOCTOR and ADMIN (QUIRK-01) allowed; others 403.
        foreach (['PHARMACIST', 'PATIENT', 'RECEPTIONIST', 'TECHNICIAN', 'ACCOUNTANT'] as $role) {
            $this->putJson("/api/prescriptions/$prescriptionAId", $bodyA, $this->auth($role))
                ->assertForbidden()
                ->assertContent(self::FORBIDDEN);
        }
        $this->putJson("/api/prescriptions/$prescriptionAId", $bodyA, $this->auth('ADMIN'))->assertOk();
        $this->putJson("/api/prescriptions/$prescriptionAId", $bodyA, $this->auth('DOCTOR'))->assertOk();

        // GET endpoints: RECEPTIONIST, TECHNICIAN, ACCOUNTANT -> 403.
        foreach (['RECEPTIONIST', 'TECHNICIAN', 'ACCOUNTANT'] as $role) {
            $this->getJson('/api/prescriptions', $this->auth($role))->assertForbidden()->assertContent(self::FORBIDDEN);
            $this->getJson("/api/prescriptions/$prescriptionAId", $this->auth($role))->assertForbidden()->assertContent(self::FORBIDDEN);
            $this->getJson('/api/prescriptions/medical-record/'.$recordA->med_record_id, $this->auth($role))->assertForbidden()->assertContent(self::FORBIDDEN);
        }

        // DOCTOR & PHARMACIST see all active prescriptions.
        $this->assertCount(2, $this->getJson('/api/prescriptions', $this->auth('DOCTOR'))->assertOk()->json());
        $this->assertCount(2, $this->getJson('/api/prescriptions', $this->auth('PHARMACIST'))->assertOk()->json());
        $this->getJson("/api/prescriptions/$prescriptionAId", $this->auth('PHARMACIST'))->assertOk();
        $this->getJson('/api/prescriptions/medical-record/'.$recordB->med_record_id, $this->auth('DOCTOR'))->assertOk();

        // PATIENT only sees own prescriptions and cannot access another patient's prescription.
        $listA = $this->getJson('/api/prescriptions', $patientAAuth)->assertOk()->json();
        $this->assertSame([$prescriptionAId], array_column($listA, 'prescriptionId'));
        $this->getJson("/api/prescriptions/$prescriptionAId", $patientAAuth)->assertOk();
        $this->getJson('/api/prescriptions/medical-record/'.$recordA->med_record_id, $patientAAuth)->assertOk();

        $this->getJson("/api/prescriptions/$prescriptionBId", $patientAAuth)
            ->assertStatus(400)
            ->assertContent('Patient is not allowed to access this prescription');
        $this->getJson('/api/prescriptions/medical-record/'.$recordB->med_record_id, $patientAAuth)
            ->assertStatus(400)
            ->assertContent('Patient is not allowed to access this prescription');
        $this->getJson("/api/prescriptions/$prescriptionAId", $patientBAuth)
            ->assertStatus(400)
            ->assertContent('Patient is not allowed to access this prescription');

        // PATIENT without patient profile -> 404.
        $this->getJson('/api/prescriptions', $this->auth('PATIENT'))
            ->assertNotFound()
            ->assertContent('Patient profile not found for account: patient@person-one.test');

        // ADMIN on GET hits isCurrentUserPatient() == true due to QUIRK-01 -> 404 when admin has no patient profile.
        $this->getJson('/api/prescriptions', $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Patient profile not found for account: admin@person-one.test');
        $this->getJson("/api/prescriptions/$prescriptionAId", $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Patient profile not found for account: admin@person-one.test');
        $this->getJson('/api/prescriptions/medical-record/'.$recordA->med_record_id, $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Patient profile not found for account: admin@person-one.test');

        // POST /{id}/dispense: ADMIN (explicit in @PreAuthorize) & PHARMACIST allowed; DOCTOR, PATIENT, RECEPTIONIST, TECHNICIAN, ACCOUNTANT -> 403.
        foreach (['DOCTOR', 'PATIENT', 'RECEPTIONIST', 'TECHNICIAN', 'ACCOUNTANT'] as $role) {
            $this->postJson("/api/prescriptions/$prescriptionAId/dispense", [], $this->auth($role))
                ->assertForbidden()
                ->assertContent(self::FORBIDDEN);
        }
        PaymentRecord::where('prescription_id', $prescriptionAId)->update(['payment_status' => PaymentStatus::PAID->value]);
        $this->postJson("/api/prescriptions/$prescriptionAId/dispense", [], $this->auth('ADMIN'))
            ->assertOk()
            ->assertJsonPath('active', false);

        PaymentRecord::where('prescription_id', $prescriptionBId)->update(['payment_status' => PaymentStatus::PAID->value]);
        // DELETE /{id}: ADMIN & DOCTOR allowed; PHARMACIST, PATIENT, RECEPTIONIST, TECHNICIAN, ACCOUNTANT -> 403.
        foreach (['PHARMACIST', 'PATIENT', 'RECEPTIONIST', 'TECHNICIAN', 'ACCOUNTANT'] as $role) {
            $this->deleteJson("/api/prescriptions/$prescriptionBId", [], $this->auth($role))
                ->assertForbidden()
                ->assertContent(self::FORBIDDEN);
        }
        $this->deleteJson("/api/prescriptions/$prescriptionBId", [], $this->auth('DOCTOR'))
            ->assertOk()
            ->assertJsonPath('active', false);
    }

    public function test_crud_happy_path_response_shape_ordering_normalization_and_updated_at_parity(): void
    {
        Carbon::setTestNow('2026-11-17 09:00:00');
        $record1 = $this->createMedicalRecord();
        $record2 = $this->createMedicalRecord();

        $med1 = $this->createMedicine('Paracetamol 500mg', '1500.50');
        $med2 = $this->createMedicine('Vitamin C 500mg', '2000.00');
        $this->createLot($med1, 'LOT-M1', '2026-11-17', 50); // expires today -> valid
        $this->createLot($med2, 'LOT-M2', '2027-01-01', 50);

        // 1. Brand-new POST returns 201, exact camelCase keys, null paymentStatus/totalPrice (Hibernate inverse @OneToOne quirk), updatedAt=null.
        $created1 = $this->postJson('/api/prescriptions', [
            'medicalRecordId' => $record1->med_record_id,
            'note' => '  Uống đủ liều  ',
            'extraIgnoredField' => 'ignored',
            'details' => [
                [
                    'medicineId' => $med1->medicine_id,
                    'dosage' => '  500mg  ',
                    'frequency' => '  2 lần/ngày  ',
                    'duration' => '  5 ngày  ',
                    'quantity' => 3,
                    'instruction' => '  Sau ăn sáng  ',
                ],
                [
                    'medicineId' => $med2->medicine_id,
                    'dosage' => '500mg',
                    'frequency' => '1 lần/ngày',
                    'duration' => '5 ngày',
                    'quantity' => 2,
                    'instruction' => '   ',
                ],
            ],
        ], $this->auth('DOCTOR'))->assertCreated()->json();

        $this->assertSame(
            ['prescriptionId', 'medicalRecordId', 'note', 'active', 'createdAt', 'updatedAt', 'details', 'paymentStatus', 'totalPrice'],
            array_keys($created1),
        );
        $this->assertSame($record1->med_record_id, $created1['medicalRecordId']);
        $this->assertSame('Uống đủ liều', $created1['note']);
        $this->assertTrue($created1['active']);
        $this->assertSame('2026-11-17T09:00:00', $created1['createdAt']);
        $this->assertNull($created1['updatedAt']);
        $this->assertNull($created1['paymentStatus']);
        $this->assertNull($created1['totalPrice']);
        $this->assertCount(2, $created1['details']);
        $this->assertSame(
            ['prescriptionDetailId', 'medicineId', 'medicineName', 'dosage', 'frequency', 'duration', 'quantity', 'instruction'],
            array_keys($created1['details'][0]),
        );
        $this->assertSame('Paracetamol 500mg', $created1['details'][0]['medicineName']);
        $this->assertSame('500mg', $created1['details'][0]['dosage']);
        $this->assertSame('Sau ăn sáng', $created1['details'][0]['instruction']);
        // Blank optional instruction trimmed to '' in immediate response, stored as NULL in DB (StoresEmptyStringAsNull).
        $this->assertSame('', $created1['details'][1]['instruction']);
        $this->assertNull(PrescriptionDetail::find($created1['details'][1]['prescriptionDetailId'])->instruction);

        $id1 = $created1['prescriptionId'];

        // PaymentRecord PR-{id} was created in DB with BigDecimal total: 3*1500.50 + 2*2000.00 = 8501.50.
        $payment1 = PaymentRecord::where('prescription_id', $id1)->first();
        $this->assertNotNull($payment1);
        $this->assertSame('PR-'.$id1, $payment1->request_code);
        $this->assertSame(PaymentStatus::UNPAID, $payment1->payment_status);
        $this->assertSame('0.00', $payment1->received_amount);
        $this->assertSame('8501.50', $payment1->total_price);

        // Subsequent GET reflects PaymentRecord (UNPAID, 8501.5) and ordered details (prescription_detail_id ASC).
        $fetched1 = $this->getJson("/api/prescriptions/$id1", $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame('UNPAID', $fetched1['paymentStatus']);
        $this->assertSame(8501.5, $fetched1['totalPrice']);
        $this->assertNull($fetched1['details'][1]['instruction']);
        $this->assertLessThan($fetched1['details'][1]['prescriptionDetailId'], $fetched1['details'][0]['prescriptionDetailId']);

        // GET by medicalRecordId.
        $byRecord = $this->getJson('/api/prescriptions/medical-record/'.$record1->med_record_id, $this->auth('PHARMACIST'))
            ->assertOk()
            ->json();
        $this->assertSame($id1, $byRecord['prescriptionId']);

        // Create second prescription 1 hour later -> GET list returns newest createdAt DESC.
        Carbon::setTestNow('2026-11-17 10:00:00');
        $id2 = $this->postJson('/api/prescriptions', $this->payload($record2, [
            $this->detailPayload($med2, ['quantity' => 1]),
        ]), $this->auth('DOCTOR'))->assertCreated()->json('prescriptionId');

        $list = $this->getJson('/api/prescriptions', $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame([$id2, $id1], array_column($list, 'prescriptionId'));

        // PUT with only details changed (same medicalRecordId & note) -> DB updated_at stays null, response updatedAt stays null, payment totalPrice updates.
        Carbon::setTestNow('2026-11-17 11:00:00');
        $putDetailsOnly = $this->putJson("/api/prescriptions/$id1", [
            'medicalRecordId' => $record1->med_record_id,
            'note' => 'Uống đủ liều',
            'details' => [
                $this->detailPayload($med2, ['quantity' => 4]),
            ],
        ], $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertNull($putDetailsOnly['updatedAt']);
        $this->assertSame('UNPAID', $putDetailsOnly['paymentStatus']);
        $this->assertSame(8000, $putDetailsOnly['totalPrice']);
        $this->assertCount(1, $putDetailsOnly['details']);
        $this->assertNull(Prescription::find($id1)->updated_at);

        // PUT changing note -> response keeps previous updatedAt (null), DB stores 12:00:00.
        Carbon::setTestNow('2026-11-17 12:00:00');
        $putWithNote = $this->putJson("/api/prescriptions/$id1", [
            'medicalRecordId' => $record1->med_record_id,
            'note' => 'Ghi chú mới',
            'details' => [
                $this->detailPayload($med2, ['quantity' => 5]),
            ],
        ], $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertNull($putWithNote['updatedAt']);
        $this->assertSame(10000, $putWithNote['totalPrice']);
        $this->assertSame('2026-11-17T12:00:00', JavaDate::localDateTime(Prescription::find($id1)->getAttribute('updated_at')));

        // DELETE -> response keeps previous updatedAt (12:00:00), DB stores 13:00:00 and is_active = 0.
        Carbon::setTestNow('2026-11-17 13:00:00');
        $deleted = $this->deleteJson("/api/prescriptions/$id1", [], $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertFalse($deleted['active']);
        $this->assertSame('2026-11-17T12:00:00', $deleted['updatedAt']);
        $this->assertSame(0, Prescription::find($id1)->is_active);
        $this->assertSame('2026-11-17T13:00:00', JavaDate::localDateTime(Prescription::find($id1)->getAttribute('updated_at')));

        // Second DELETE / GET on deactivated prescription returns 404.
        $this->deleteJson("/api/prescriptions/$id1", [], $this->auth('DOCTOR'))
            ->assertNotFound()
            ->assertContent('Prescription not found with id: '.$id1);
        $this->getJson("/api/prescriptions/$id1", $this->auth('DOCTOR'))
            ->assertNotFound()
            ->assertContent('Prescription not found with id: '.$id1);
        $this->getJson('/api/prescriptions/medical-record/'.$record1->med_record_id, $this->auth('DOCTOR'))
            ->assertNotFound()
            ->assertContent('Prescription not found with medical record id: '.$record1->med_record_id);

        // Reactivating deactivated prescription via POST keeps prescriptionId, replaces details, updates UNPAID totalPrice, returns previous updatedAt (13:00:00) while DB stores 14:00:00.
        Carbon::setTestNow('2026-11-17 14:00:00');
        $reactivated = $this->postJson('/api/prescriptions', $this->payload($record1, [
            $this->detailPayload($med1, ['quantity' => 2]),
        ], ['note' => 'Đơn tái tạo']), $this->auth('DOCTOR'))->assertCreated()->json();
        $this->assertSame($id1, $reactivated['prescriptionId']);
        $this->assertTrue($reactivated['active']);
        $this->assertSame('Đơn tái tạo', $reactivated['note']);
        $this->assertSame('2026-11-17T13:00:00', $reactivated['updatedAt']);
        $this->assertSame('UNPAID', $reactivated['paymentStatus']);
        $this->assertSame(3001, $reactivated['totalPrice']);
        $this->assertCount(1, $reactivated['details']);
        $this->assertSame($med1->medicine_id, $reactivated['details'][0]['medicineId']);
        $this->assertSame('2026-11-17T14:00:00', JavaDate::localDateTime(Prescription::find($id1)->getAttribute('updated_at')));
    }

    public function test_dosing_schedule_controls_quantity_payment_and_dispensing_on_create_and_update(): void
    {
        $record = $this->createMedicalRecord();
        $medicine = $this->createMedicine('Amoxicillin 500mg', '1500.50');
        $lot = $this->createLot($medicine, 'AMOX', '2030-01-01', 30);
        $detail = $this->detailPayload($medicine, [
            'dosage' => '1 viên',
            'frequency' => 'Ngày 2 lần',
            'duration' => '7 ngày',
            'quantity' => 10,
        ]);

        $id = $this->postJson('/api/prescriptions', $this->payload($record, [$detail]), $this->auth('DOCTOR'))
            ->assertCreated()->assertJsonPath('details.0.quantity', 14)->json('prescriptionId');
        $payment = PaymentRecord::where('prescription_id', $id)->firstOrFail();
        $this->assertSame('21007.00', $payment->total_price);
        $this->assertDatabaseHas('prescription_detail', ['prescription_id' => $id, 'quantity' => 14]);

        $detail['dosage'] = '0.5 viên';
        $detail['frequency'] = '2 lần/ngày';
        $detail['quantity'] = 99;
        $this->putJson("/api/prescriptions/$id", $this->payload($record, [$detail]), $this->auth('DOCTOR'))
            ->assertOk()->assertJsonPath('details.0.quantity', 7)->assertJsonPath('totalPrice', 10503.5);
        $this->assertSame('10503.50', $payment->refresh()->total_price);

        $payment->update(['payment_status' => PaymentStatus::PAID, 'received_amount' => $payment->total_price]);
        $this->postJson("/api/prescriptions/$id/dispense", [], $this->auth('PHARMACIST'))->assertOk();
        $this->assertSame(23, $lot->fresh()->quantity);
    }

    public function test_calculated_quantity_is_checked_against_stock_before_replacing_details(): void
    {
        $record = $this->createMedicalRecord();
        $medicine = $this->createMedicine('Drug');
        $this->createLot($medicine, 'LOT', '2030-01-01', 12);
        $detail = $this->detailPayload($medicine, [
            'dosage' => '1 viên', 'frequency' => 'Ngày 2 lần', 'duration' => '7 ngày', 'quantity' => 1,
        ]);
        $error = "Dược phẩm 'Drug' không đủ tồn kho khả dụng. Tồn kho thực tế: 12, Yêu cầu kê đơn: 14";
        $this->postJson('/api/prescriptions', $this->payload($record, [$detail]), $this->auth('DOCTOR'))
            ->assertStatus(400)->assertContent($error);
        $this->assertDatabaseMissing('prescription', ['med_record_id' => $record->med_record_id]);

        $valid = ['duration' => '6 ngày'] + $detail;
        $id = $this->postJson('/api/prescriptions', $this->payload($record, [$valid]), $this->auth('DOCTOR'))
            ->assertCreated()->assertJsonPath('details.0.quantity', 12)->json('prescriptionId');
        $this->putJson("/api/prescriptions/$id", $this->payload($record, [$detail]), $this->auth('DOCTOR'))
            ->assertStatus(400)->assertContent($error);
        $this->assertDatabaseHas('prescription_detail', ['prescription_id' => $id, 'quantity' => 12]);
        $this->assertDatabaseHas('payment_record', ['prescription_id' => $id, 'total_price' => 120000]);
    }

    public function test_reactivated_prescription_recalculates_each_medicine_in_its_stock_unit(): void
    {
        $record = $this->createMedicalRecord();
        $tablets = $this->createMedicine('Tablets', '1000');
        $tablets->update(['unit' => 'tablet']);
        $packets = $this->createMedicine('Packets', '2000');
        $packets->update(['unit' => 'Gói']);
        $this->createLot($tablets, 'T', '2030-01-01', 30);
        $this->createLot($packets, 'P', '2030-01-01', 12);
        $detail = $this->detailPayload($tablets, [
            'dosage' => '1', 'frequency' => 'daily', 'duration' => '2 days', 'quantity' => 1,
        ]);
        $id = $this->postJson('/api/prescriptions', $this->payload($record, [$detail]), $this->auth('DOCTOR'))
            ->assertCreated()->assertJsonPath('details.0.quantity', 2)->json('prescriptionId');
        $this->deleteJson("/api/prescriptions/$id", [], $this->auth('DOCTOR'))->assertOk();

        $this->postJson('/api/prescriptions', $this->payload($record, [
            $this->detailPayload($tablets, ['dosage' => '2 viên', 'frequency' => 'Ngày 3 lần', 'duration' => '5 ngày']),
            $this->detailPayload($packets, ['dosage' => '1 gói', 'frequency' => '2 lần/ngày', 'duration' => '3 ngày']),
        ]), $this->auth('DOCTOR'))->assertCreated()
            ->assertJsonPath('prescriptionId', $id)
            ->assertJsonPath('details.0.quantity', 30)
            ->assertJsonPath('details.1.quantity', 6)
            ->assertJsonPath('totalPrice', 42000);
    }

    public function test_invalid_dosing_schedules_cannot_fall_back_to_the_supplied_quantity(): void
    {
        $record = $this->createMedicalRecord();
        $medicine = $this->createMedicine('Drug');
        $this->createLot($medicine, 'LOT', '2030-01-01', 50);
        $detail = $this->detailPayload($medicine, [
            'dosage' => '1 viên', 'frequency' => 'Ngày 2 lần', 'duration' => '7 ngày', 'quantity' => 1,
        ]);
        foreach ([
            ['dosage' => '-1 viên'],
            ['dosage' => '0 viên'],
            ['dosage' => '1 gói'],
            ['dosage' => '0.5 viên', 'frequency' => 'Ngày 1 lần'],
            ['frequency' => 'Ngày 0 lần'],
            ['frequency' => 'Ngày 1.5 lần'],
            ['frequency' => 'khi cần'],
            ['duration' => '0 ngày'],
            ['duration' => '7-10 ngày'],
            ['duration' => '99999999999999999999999 ngày'],
        ] as $invalid) {
            $this->postJson('/api/prescriptions', $this->payload($record, [$invalid + $detail]), $this->auth('DOCTOR'))
                ->assertStatus(400);
        }
        $this->assertDatabaseMissing('prescription', ['med_record_id' => $record->med_record_id]);
    }

    public function test_validation_nested_keys_malformed_body_and_path_errors(): void
    {
        // Malformed JSON -> 400 plain text.
        $this->call(
            'POST',
            '/api/prescriptions',
            [],
            [],
            [],
            $this->transformHeadersToServerVars($this->auth('DOCTOR') + ['Content-Type' => 'application/json']),
            '{invalid-json',
        )->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Wrong numeric / list / object types -> 400 plain text (not field map).
        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 'not-a-long',
            'details' => [],
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 1,
            'details' => 'not-a-list',
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 1,
            'details' => [123],
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 1,
            'details' => [[
                'medicineId' => 1,
                'dosage' => '500mg',
                'frequency' => '2x',
                'duration' => '5d',
                'quantity' => 'abc',
            ]],
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 1,
            'details' => [[
                'medicineId' => true,
                'dosage' => '500mg',
                'frequency' => '2x',
                'duration' => '5d',
                'quantity' => 1,
            ]],
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Top-level constraints -> 400 JSON field map.
        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => null,
            'note' => str_repeat('n', 1001),
            'details' => [],
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertExactJson([
            'medicalRecordId' => 'Medical record id must not be null',
            'note' => 'Note must not exceed 1000 characters',
            'details' => 'Prescription details must not be empty',
        ]);

        // Nested details[0].* constraints -> exact details[0].quantity key & messages.
        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 1,
            'details' => [
                [
                    'medicineId' => null,
                    'dosage' => '   ',
                    'frequency' => '',
                    'duration' => null,
                    'quantity' => 0,
                    'instruction' => str_repeat('i', 501),
                ],
                [
                    'medicineId' => 1,
                    'dosage' => str_repeat('a', 101),
                    'frequency' => str_repeat('b', 101),
                    'duration' => str_repeat('c', 101),
                    'quantity' => null,
                    'instruction' => 'ok',
                ],
            ],
        ], $this->auth('DOCTOR'))->assertStatus(400)->assertExactJson([
            'details[0].medicineId' => 'Medicine id must not be null',
            'details[0].dosage' => 'Dosage must not be blank',
            'details[0].frequency' => 'Frequency must not be blank',
            'details[0].duration' => 'Duration must not be blank',
            'details[0].quantity' => 'Quantity must be greater than or equal to 1',
            'details[0].instruction' => 'Instruction must not exceed 500 characters',
            'details[1].dosage' => 'Dosage must not exceed 100 characters',
            'details[1].frequency' => 'Frequency must not exceed 100 characters',
            'details[1].duration' => 'Duration must not exceed 100 characters',
            'details[1].quantity' => 'Quantity must not be null',
        ]);

        // Non-numeric path variables -> 500 matching Spring MethodArgumentTypeMismatchException.
        $this->getJson('/api/prescriptions/abc', $this->auth('DOCTOR'))
            ->assertStatus(500)
            ->assertContent('An unexpected error occurred: Method parameter \'id\': Failed to convert value of type \'java.lang.String\' to required type \'java.lang.Long\'; For input string: "abc"');
        $this->getJson('/api/prescriptions/medical-record/xyz', $this->auth('DOCTOR'))
            ->assertStatus(500)
            ->assertContent('An unexpected error occurred: Method parameter \'medicalRecordId\': Failed to convert value of type \'java.lang.String\' to required type \'java.lang.Long\'; For input string: "xyz"');
    }

    public function test_business_validations_update_medical_record_and_paid_invoice_preservation(): void
    {
        Carbon::setTestNow('2026-11-17 09:00:00');
        $draftRecord = $this->createMedicalRecord(status: MedicalRecordStatus::DRAFT);
        $inProgressRecord = $this->createMedicalRecord(status: MedicalRecordStatus::IN_PROGRESS);
        $lockedRecord = $this->createMedicalRecord(status: MedicalRecordStatus::LOCKED);
        $completedA = $this->createMedicalRecord(status: MedicalRecordStatus::COMPLETED);
        $completedB = $this->createMedicalRecord(status: MedicalRecordStatus::COMPLETED);
        $completedC = $this->createMedicalRecord(status: MedicalRecordStatus::COMPLETED);

        $med = $this->createMedicine('Amoxicillin 500mg', '3000.00');
        $inactiveMed = $this->createMedicine('Inactive Drug', '5000.00', 0);
        // Stock: 5 valid (today) + 3 expired (ignored) + 50 inactive (ignored) => 5 available.
        $this->createLot($med, 'LOT-TODAY', '2026-11-17', 5);
        $this->createLot($med, 'LOT-EXPIRED', '2026-11-16', 3);
        $this->createLot($med, 'LOT-INACTIVE', '2027-01-01', 50, 0);

        // Missing medical record -> 404.
        $this->postJson('/api/prescriptions', [
            'medicalRecordId' => 999999,
            'note' => null,
            'details' => [$this->detailPayload($med, ['quantity' => 1])],
        ], $this->auth('DOCTOR'))
            ->assertNotFound()
            ->assertContent('Medical record not found with id: 999999');

        // Non-COMPLETED medical records -> 400.
        foreach ([$draftRecord, $inProgressRecord, $lockedRecord] as $nonCompleted) {
            $this->postJson('/api/prescriptions', $this->payload($nonCompleted, [
                $this->detailPayload($med, ['quantity' => 1]),
            ]), $this->auth('DOCTOR'))
                ->assertStatus(400)
                ->assertContent('Only completed medical records can have prescriptions');
        }

        // Missing or inactive medicine -> 404.
        $this->postJson('/api/prescriptions', $this->payload($completedA, [
            $this->detailPayload($med, ['medicineId' => 999999, 'quantity' => 1]),
        ]), $this->auth('DOCTOR'))
            ->assertNotFound()
            ->assertContent('Medicine not found with id: 999999');

        $this->postJson('/api/prescriptions', $this->payload($completedA, [
            $this->detailPayload($inactiveMed, ['quantity' => 1]),
        ]), $this->auth('DOCTOR'))
            ->assertNotFound()
            ->assertContent('Medicine not found with id: '.$inactiveMed->medicine_id);

        // Insufficient stock (6 > 5) -> 400 Vietnamese message.
        $this->postJson('/api/prescriptions', $this->payload($completedA, [
            $this->detailPayload($med, ['quantity' => 6]),
        ]), $this->auth('DOCTOR'))
            ->assertStatus(400)
            ->assertContent("Dược phẩm 'Amoxicillin 500mg' không đủ tồn kho khả dụng. Tồn kho thực tế: 5, Yêu cầu kê đơn: 6");

        // Duplicate medicine across two details (4 + 4 = 8 > 5, each <= 5) passes create validation (matches Java loop).
        $prescriptionAId = $this->postJson('/api/prescriptions', $this->payload($completedA, [
            $this->detailPayload($med, ['quantity' => 4]),
            $this->detailPayload($med, ['quantity' => 4, 'dosage' => '250mg']),
        ]), $this->auth('DOCTOR'))->assertCreated()->json('prescriptionId');

        // Active prescription already exists on medical record -> 400.
        $this->postJson('/api/prescriptions', $this->payload($completedA, [
            $this->detailPayload($med, ['quantity' => 1]),
        ]), $this->auth('DOCTOR'))
            ->assertStatus(400)
            ->assertContent('Prescription already exists for this medical record');

        // Mark invoice PAID (totalPrice = 8 * 3000 = 24000), then update details to qty 2 (6000) -> totalPrice MUST remain 24000!
        PaymentRecord::where('prescription_id', $prescriptionAId)->update([
            'payment_status' => PaymentStatus::PAID->value,
            'received_amount' => '24000.00',
        ]);
        $updatedPaid = $this->putJson("/api/prescriptions/$prescriptionAId", $this->payload($completedA, [
            $this->detailPayload($med, ['quantity' => 2]),
        ]), $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame('PAID', $updatedPaid['paymentStatus']);
        $this->assertSame(24000, $updatedPaid['totalPrice']);
        $this->assertSame('24000.00', PaymentRecord::where('prescription_id', $prescriptionAId)->first()->total_price);

        // Create prescription on completedB, then try moving prescriptionA to completedB -> 400 BusinessException.
        $prescriptionBId = $this->postJson('/api/prescriptions', $this->payload($completedB, [
            $this->detailPayload($med, ['quantity' => 1]),
        ]), $this->auth('DOCTOR'))->assertCreated()->json('prescriptionId');

        $this->putJson("/api/prescriptions/$prescriptionAId", $this->payload($completedB, [
            $this->detailPayload($med, ['quantity' => 1]),
        ]), $this->auth('DOCTOR'))
            ->assertStatus(400)
            ->assertContent('Prescription already exists for this medical record');

        // Deactivate prescriptionB, then move prescriptionA to completedB -> hits unique uk_prescription_medical_record -> 400 DB constraint.
        $this->deleteJson("/api/prescriptions/$prescriptionBId", [], $this->auth('DOCTOR'))->assertOk();
        $this->putJson("/api/prescriptions/$prescriptionAId", $this->payload($completedB, [
            $this->detailPayload($med, ['quantity' => 1]),
        ]), $this->auth('DOCTOR'))
            ->assertStatus(400)
            ->assertContent(self::DB_CONSTRAINT);

        // Moving prescriptionA to completedC (no prescription) succeeds.
        $this->putJson("/api/prescriptions/$prescriptionAId", $this->payload($completedC, [
            $this->detailPayload($med, ['quantity' => 2]),
        ]), $this->auth('DOCTOR'))
            ->assertOk()
            ->assertJsonPath('medicalRecordId', $completedC->med_record_id);

        // Direct service guards for empty details / quantity < 1.
        $service = app(PrescriptionService::class);
        try {
            $service->createPrescription([
                'medicalRecordId' => $completedB->med_record_id,
                'note' => null,
                'details' => [],
            ]);
            $this->fail('Expected BusinessException for empty details');
        } catch (BusinessException $e) {
            $this->assertSame('Prescription details must not be empty', $e->getMessage());
        }

        try {
            $service->createPrescription([
                'medicalRecordId' => $completedB->med_record_id,
                'note' => null,
                'details' => [['medicineId' => $med->medicine_id, 'quantity' => 0]],
            ]);
            $this->fail('Expected BusinessException for quantity < 1');
        } catch (BusinessException $e) {
            $this->assertSame('Prescription detail quantity must be greater than or equal to 1', $e->getMessage());
        }
    }

    public function test_fefo_dispense_rollback_and_reactivating_dispensed_prescription_preserves_paid_invoice(): void
    {
        Carbon::setTestNow('2026-11-17 09:00:00');
        $record = $this->createMedicalRecord();
        $medA = $this->createMedicine('Drug A', '1000.00');
        $medB = $this->createMedicine('Drug B', '5000.00');

        // Drug A lots: expired (5), inactive (20), zero-qty (0), today (4), near future (6), far future (10).
        $lotAExpired = $this->createLot($medA, 'A-EXP', '2026-11-16', 5, 1);
        $lotAInactive = $this->createLot($medA, 'A-INACT', '2026-11-18', 20, 0);
        $lotAZero = $this->createLot($medA, 'A-ZERO', '2026-11-18', 0, 1);
        $lotAToday = $this->createLot($medA, 'A-TODAY', '2026-11-17', 4, 1);
        $lotANear = $this->createLot($medA, 'A-NEAR', '2026-12-01', 6, 1);
        $lotAFar = $this->createLot($medA, 'A-FAR', '2027-03-01', 10, 1);

        // Drug B starts with 5 in stock.
        $lotB = $this->createLot($medB, 'B-ONLY', '2027-01-01', 5, 1);

        $prescriptionId = $this->postJson('/api/prescriptions', $this->payload($record, [
            $this->detailPayload($medA, ['quantity' => 8]),
            $this->detailPayload($medB, ['quantity' => 5]),
        ]), $this->auth('DOCTOR'))->assertCreated()->json('prescriptionId');

        // 1. Missing PaymentRecord -> 400 Vietnamese message.
        $payment = PaymentRecord::where('prescription_id', $prescriptionId)->firstOrFail();
        $paymentBackup = $payment->only(['prescription_id', 'request_code', 'total_price', 'received_amount', 'payment_status']);
        $payment->delete();

        $this->postJson("/api/prescriptions/$prescriptionId/dispense", [], $this->auth('PHARMACIST'))
            ->assertStatus(400)
            ->assertContent('Hóa đơn thanh toán cho đơn thuốc này không tồn tại.');

        // 2. UNPAID and PARTIAL -> 400 Vietnamese message.
        $payment = PaymentRecord::create($paymentBackup);
        $this->postJson("/api/prescriptions/$prescriptionId/dispense", [], $this->auth('PHARMACIST'))
            ->assertStatus(400)
            ->assertContent('Đơn thuốc chưa được thanh toán. Vui lòng thanh toán trước khi cấp phát.');

        $payment->update(['payment_status' => PaymentStatus::PARTIAL, 'received_amount' => '1000.00']);
        $this->postJson("/api/prescriptions/$prescriptionId/dispense", [], $this->auth('PHARMACIST'))
            ->assertStatus(400)
            ->assertContent('Đơn thuốc chưa được thanh toán. Vui lòng thanh toán trước khi cấp phát.');

        // 3. Mark PAID (totalPrice = 8*1000 + 5*5000 = 33000), drop Drug B stock to 3 so detail #2 fails AFTER detail #1 deducts -> MUST rollback detail #1!
        $payment->update(['payment_status' => PaymentStatus::PAID, 'received_amount' => '33000.00']);
        $lotB->update(['quantity' => 3]);

        $this->postJson("/api/prescriptions/$prescriptionId/dispense", [], $this->auth('PHARMACIST'))
            ->assertStatus(400)
            ->assertContent("Dược phẩm 'Drug B' không đủ tồn kho khả dụng để cấp phát. Yêu cầu: 5, Có sẵn: 3");

        // Verify complete rollback of Drug A lots and prescription active flag.
        $this->assertSame(4, $lotAToday->fresh()->quantity);
        $this->assertSame(6, $lotANear->fresh()->quantity);
        $this->assertSame(10, $lotAFar->fresh()->quantity);
        $this->assertSame(3, $lotB->fresh()->quantity);
        $this->assertSame(1, Prescription::find($prescriptionId)->is_active);

        // 4. Replenish Drug B to 5 and dispense successfully via FEFO.
        $lotB->update(['quantity' => 5]);
        Carbon::setTestNow('2026-11-17 15:00:00');
        $dispensed = $this->postJson("/api/prescriptions/$prescriptionId/dispense", [], $this->auth('PHARMACIST'))
            ->assertOk()
            ->json();

        $this->assertFalse($dispensed['active']);
        $this->assertNull($dispensed['updatedAt']); // previous updated_at before dispense was null
        $this->assertSame('PAID', $dispensed['paymentStatus']);
        $this->assertSame(33000, $dispensed['totalPrice']);
        $this->assertSame('2026-11-17T15:00:00', JavaDate::localDateTime(Prescription::find($prescriptionId)->getAttribute('updated_at')));

        // Verify FEFO deductions: Drug A needed 8 -> A-TODAY (4->0), A-NEAR (6->2), A-FAR untouched (10), expired/inactive/zero untouched.
        $this->assertSame(0, $lotAToday->fresh()->quantity);
        $this->assertSame(2, $lotANear->fresh()->quantity);
        $this->assertSame(10, $lotAFar->fresh()->quantity);
        $this->assertSame(5, $lotAExpired->fresh()->quantity);
        $this->assertSame(20, $lotAInactive->fresh()->quantity);
        $this->assertSame(0, $lotAZero->fresh()->quantity);
        $this->assertSame(0, $lotB->fresh()->quantity);
        $this->assertSame(0, Prescription::find($prescriptionId)->is_active);

        // Dispensing again returns 404.
        $this->postJson("/api/prescriptions/$prescriptionId/dispense", [], $this->auth('PHARMACIST'))
            ->assertNotFound()
            ->assertContent('Prescription not found with id: '.$prescriptionId);

        // 5. QUIRK-NEW: Re-creating prescription for the SAME medical record after dispense reactivates the same prescriptionId,
        // replaces details, and preserves the existing PAID invoice (including original totalPrice = 33000 instead of 2000).
        Carbon::setTestNow('2026-11-17 16:00:00');
        $reactivatedAfterDispense = $this->postJson('/api/prescriptions', $this->payload($record, [
            $this->detailPayload($medA, ['quantity' => 2]),
        ], ['note' => 'Kê lại sau cấp phát']), $this->auth('DOCTOR'))->assertCreated()->json();

        $this->assertSame($prescriptionId, $reactivatedAfterDispense['prescriptionId']);
        $this->assertTrue($reactivatedAfterDispense['active']);
        $this->assertSame('Kê lại sau cấp phát', $reactivatedAfterDispense['note']);
        $this->assertSame('2026-11-17T15:00:00', $reactivatedAfterDispense['updatedAt']);
        $this->assertSame('PAID', $reactivatedAfterDispense['paymentStatus']);
        $this->assertSame(33000, $reactivatedAfterDispense['totalPrice']);
        $this->assertCount(1, $reactivatedAfterDispense['details']);
        $this->assertSame(2, $reactivatedAfterDispense['details'][0]['quantity']);
        $this->assertSame('33000.00', PaymentRecord::where('prescription_id', $prescriptionId)->first()->total_price);
        $this->assertSame(PaymentStatus::PAID, PaymentRecord::where('prescription_id', $prescriptionId)->first()->payment_status);
    }

    public function test_dispensed_history_is_read_only_and_scoped_to_the_patient(): void
    {
        [, $patient, $owner] = $this->createPatientWithAuth('owner@test.local', 'Owner');
        [, , $other] = $this->createPatientWithAuth('other@test.local', 'Other');
        $record = $this->createMedicalRecord($patient);
        $medicine = $this->createMedicine('Drug A', '1000.00');
        $lot = $this->createLot($medicine, 'LOT-HISTORY', '2027-01-01', 20);
        $body = $this->payload($record, [$this->detailPayload($medicine)]);
        $id = $this->postJson('/api/prescriptions', $body, $this->auth('DOCTOR'))->assertCreated()->json('prescriptionId');
        PaymentRecord::where('prescription_id', $id)->update(['payment_status' => PaymentStatus::PAID->value]);

        $this->getJson('/api/prescriptions', $owner)->assertJsonPath('0.active', true)->assertJsonMissingPath('0.historyId');
        $this->postJson("/api/prescriptions/$id/dispense", [], $this->auth('PHARMACIST'))->assertOk();
        $record->update(['status' => MedicalRecordStatus::LOCKED]);

        $history = $this->getJson('/api/prescriptions', $owner)->assertOk()->assertJsonCount(1)
            ->assertJsonPath('0.active', false)->assertJsonPath('0.paymentStatus', 'PAID')
            ->assertJsonPath('0.dispensedAt', '2026-11-17T09:00:00')
            ->assertJsonPath('0.details.0.instruction', 'Uống sau ăn')->json('0');
        $this->assertNotNull($history['historyId']);
        foreach (["/api/prescriptions/$id", '/api/prescriptions/medical-record/'.$record->med_record_id] as $path) {
            $this->getJson($path, $owner)->assertOk()->assertExactJson($history);
            $this->getJson($path, $other)->assertNotFound();
            $this->getJson($path, $this->auth('PHARMACIST'))->assertNotFound();
        }
        $this->getJson('/api/prescriptions', $other)->assertOk()->assertExactJson([]);
        $this->getJson('/api/prescriptions', $this->auth('PHARMACIST'))->assertOk()->assertExactJson([]);
        $this->getJson('/api/prescriptions', $this->auth('DOCTOR'))->assertOk()->assertExactJson([]);
        $this->postJson("/api/prescriptions/$id/dispense", [], $this->auth('PHARMACIST'))->assertNotFound();
        $this->assertSame(10, $lot->fresh()->quantity);
        $this->assertDatabaseCount('prescription_history', 1);
    }

    public function test_represcribing_preserves_each_dispense_but_not_a_paid_cancellation(): void
    {
        [, $patient, $owner] = $this->createPatientWithAuth('history@test.local', 'Owner');
        $record = $this->createMedicalRecord($patient);
        $medicine = $this->createMedicine('Drug B', '1000.00');
        $this->createLot($medicine, 'LOT-REISSUE', '2027-01-01', 20);
        $doctor = $this->auth('DOCTOR');
        $pharmacist = $this->auth('PHARMACIST');
        foreach ([2, 3, 4] as $quantity) {
            $body = $this->payload($record, [$this->detailPayload($medicine, ['quantity' => $quantity])]);
            $id = $this->postJson('/api/prescriptions', $body, $doctor)->assertCreated()->json('prescriptionId');
            PaymentRecord::where('prescription_id', $id)->update(['payment_status' => PaymentStatus::PAID->value]);
            if ($quantity === 4) {
                $this->deleteJson("/api/prescriptions/$id", [], $doctor)->assertOk();
            } else {
                $this->postJson("/api/prescriptions/$id/dispense", [], $pharmacist)->assertOk();
            }
        }

        $history = $this->getJson('/api/prescriptions', $owner)->assertOk()->assertJsonCount(2)
            ->assertJsonPath('0.details.0.quantity', 3)->assertJsonPath('1.details.0.quantity', 2)->json();
        $this->assertNotSame($history[0]['historyId'], $history[1]['historyId']);
        $this->getJson('/api/prescriptions/medical-record/'.$record->med_record_id, $owner)
            ->assertOk()->assertExactJson($history[0]);
    }

    public function test_failed_dispense_never_creates_a_history_entry(): void
    {
        [, $patient, $owner] = $this->createPatientWithAuth('failed@test.local', 'Owner');
        $record = $this->createMedicalRecord($patient);
        $medicine = $this->createMedicine('Drug C', '1000.00');
        $lot = $this->createLot($medicine, 'LOT-FAIL', '2027-01-01', 10);
        $body = $this->payload($record, [$this->detailPayload($medicine)]);
        $id = $this->postJson('/api/prescriptions', $body, $this->auth('DOCTOR'))->assertCreated()->json('prescriptionId');
        $this->postJson("/api/prescriptions/$id/dispense", [], $this->auth('PHARMACIST'))->assertStatus(400);
        PaymentRecord::where('prescription_id', $id)->update(['payment_status' => PaymentStatus::PAID->value]);
        $lot->update(['quantity' => 1]);
        $this->postJson("/api/prescriptions/$id/dispense", [], $this->auth('PHARMACIST'))->assertStatus(400);
        $this->getJson('/api/prescriptions', $owner)->assertOk()->assertJsonCount(1)->assertJsonPath('0.active', true);
        $this->assertDatabaseCount('prescription_history', 0);
    }

    public function test_null_expiry_date_difference_between_validate_and_dispense(): void
    {
        // Schema declares medicine_lot.expiry_date NOT NULL, so verify the Java null-expiry difference in service logic
        // using in-memory MedicineLot instances with expiry_date = null.
        Carbon::setTestNow('2026-11-17 09:00:00');
        $record = $this->createMedicalRecord();
        $medicine = $this->createMedicine('Null Expiry Drug', '1000.00');

        $datedLot = new MedicineLot([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOT-DATED',
            'expiry_date' => '2026-12-01',
            'quantity' => 3,
            'is_active' => 1,
        ]);
        $nullExpiryLot = new MedicineLot([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOT-NULL',
            'expiry_date' => null,
            'quantity' => 5,
            'is_active' => 1,
        ]);

        $lotRepo = new class($datedLot, $nullExpiryLot) extends MedicineLotRepository
        {
            /** @var list<MedicineLot> */
            public array $saved = [];

            public function __construct(
                private MedicineLot $dated,
                private MedicineLot $nullExpiry,
            ) {}

            public function findAllByMedicineIdAndIsActiveForUpdate(int $medicineId, int $isActive): EloquentCollection
            {
                return new EloquentCollection([$this->nullExpiry, $this->dated]);
            }

            public function save(MedicineLot $medicineLot): MedicineLot
            {
                $this->saved[] = $medicineLot;

                return $medicineLot;
            }
        };

        $service = new PrescriptionService(
            app(PrescriptionRepository::class),
            app(MedicalRecordRepository::class),
            app(MedicineRepository::class),
            $lotRepo,
            app(PaymentRecordRepository::class),
            app(PatientRepository::class),
        );

        // 1. Validate on createPrescription ignores null-expiry lot -> only 3 available (not 8), requesting 4 fails!
        try {
            $service->createPrescription($this->payload($record, [
                $this->detailPayload($medicine, ['quantity' => 4]),
            ]));
            $this->fail('Expected BusinessException because validatePrescriptionDetails excludes expiryDate = null');
        } catch (BusinessException $e) {
            $this->assertSame(
                "Dược phẩm 'Null Expiry Drug' không đủ tồn kho khả dụng. Tồn kho thực tế: 3, Yêu cầu kê đơn: 4",
                $e->getMessage(),
            );
        }

        // 2. Dispense accepts null-expiry lot and sorts it LAST (consumes datedLot 3 first, then 2 from nullExpiryLot).
        $prescription = Prescription::create([
            'med_record_id' => $record->med_record_id,
            'note' => 'Dispense null expiry',
            'is_active' => 1,
        ]);
        PrescriptionDetail::create([
            'prescription_id' => $prescription->prescription_id,
            'medicine_id' => $medicine->medicine_id,
            'dosage' => '1 viên',
            'frequency' => '1x',
            'duration' => '5d',
            'quantity' => 5,
        ]);
        PaymentRecord::create([
            'prescription_id' => $prescription->prescription_id,
            'request_code' => 'PR-'.$prescription->prescription_id,
            'total_price' => '5000.00',
            'received_amount' => '5000.00',
            'payment_status' => PaymentStatus::PAID,
        ]);

        $response = $service->dispensePrescription($prescription->prescription_id);
        $this->assertFalse($response['active']);
        $this->assertSame(['LOT-DATED', 'LOT-NULL'], array_map(static fn (MedicineLot $l): string => $l->lot_number, $lotRepo->saved));
        $this->assertSame(0, $datedLot->quantity);
        $this->assertSame(3, $nullExpiryLot->quantity);
    }
}
