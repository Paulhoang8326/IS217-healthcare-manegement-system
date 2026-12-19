<?php

namespace App\Modules\MedicalRecord\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\MedicalRecordStatus;
use App\Enums\PaymentStatus;
use App\Models\Account;
use App\Models\Appointment;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Modules\MedicalRecord\Repositories\AppointmentRepository;
use App\Modules\MedicalRecord\Repositories\LabTestRequestRepository;
use App\Modules\MedicalRecord\Repositories\MedicalRecordRepository;
use App\Modules\MedicalRecord\Repositories\MedicalServiceRequestRepository;
use App\Modules\MedicalRecord\Repositories\PaymentRecordRepository;
use App\Modules\MedicalRecord\Services\MedicalRecordBillingService;
use App\Modules\MedicalRecord\Services\MedicalRecordService;
use App\Shared\Exceptions\OptimisticLockException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Shared\PersonOneModuleTestCase;

class MedicalRecordApiTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private int $sequence = 0;

    private ?DoctorSchedule $medicalRecordSchedule = null;

    private function appointment(string $status = 'IN_PROGRESS'): Appointment
    {
        return Appointment::create(['patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => ($this->medicalRecordSchedule ??= $this->schedule())->doctor_schedule_id,
            'appointment_code' => 'APT-MR-'.(++$this->sequence), 'status' => $status]);
    }

    private function record(array $overrides = []): MedicalRecord
    {
        return MedicalRecord::create($overrides + ['appointment_id' => $this->appointment()->appointment_id,
            'doctor_id' => $this->doctor->doctor_id, 'patient_id' => $this->patient->patient_id,
            'initial_diagnosis' => 'Original diagnosis']);
    }

    private function pending(MedicalRecord $record): void
    {
        LabTestRequest::create(['med_record_id' => $record->med_record_id,
            'request_code' => 'LTR-MR-'.$record->med_record_id, 'total_price' => '10.00']);
    }

    public function test_creation_maps_all_fields_and_initializes_real_billing_invoice(): void
    {
        $appointment = $this->appointment();
        $response = $this->postJson('/api/medical-records/from-appointment/'.$appointment->appointment_id,
            ['initialDiagnosis' => 'Diagnosis', 'clinicalNotes' => 'Notes', 'unknown' => 'ignored'], $this->auth('DOCTOR'))
            ->assertCreated()->assertJsonPath('status', 'DRAFT')->assertJsonPath('initialDiagnosis', 'Diagnosis')
            ->assertJsonPath('clinicalNotes', 'Notes')->assertJsonPath('treatmentPlan', null)
            ->assertJsonPath('specialtyName', 'Test specialty')->assertJsonPath('appointmentDate', '2026-11-18')
            ->assertJsonPath('createdAt', '2026-11-17T09:00:00')->assertJsonPath('version', 0);
        $this->assertCount(21, $response->json());
        $this->assertIsNumeric($response->json('totalPrice'));
        $this->assertFalse(is_string($response->json('totalPrice')));
        $invoice = PaymentRecord::where('med_record_id', $response->json('medicalRecordId'))->firstOrFail();
        $this->assertSame('MR-'.$response->json('medicalRecordId'), $invoice->request_code);
        $this->assertSame('0.00', $invoice->total_price);
        $this->assertSame(PaymentStatus::UNPAID, $invoice->getAttribute('payment_status'));
        $this->assertNull($invoice->appointment_id);
        $this->postJson('/api/medical-records/from-appointment/'.$appointment->appointment_id,
            ['initialDiagnosis' => 'Second'], $this->auth('DOCTOR'))->assertStatus(409)
            ->assertContent('Medical record already exists for appointment id: '.$appointment->appointment_id);
    }

    public function test_create_checks_appointment_state_before_duplicate_or_doctor(): void
    {
        $appointment = $this->appointment('CONFIRMED');
        $this->postJson('/api/medical-records/from-appointment/'.$appointment->appointment_id,
            ['initialDiagnosis' => 'Diagnosis'], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertContent('Medical record can only be created for appointments in progress');
        $this->postJson('/api/medical-records/from-appointment/999999', ['initialDiagnosis' => 'Diagnosis'], $this->auth('DOCTOR'))
            ->assertNotFound()->assertContent('Appointment not found with id: 999999');
    }

    public function test_create_and_modify_enforce_doctor_ownership_and_active_profile(): void
    {
        $otherAccount = Account::create(['email' => 'other-doctor@mr.test', 'role_id' => $this->account('DOCTOR')->role_id]);
        $other = Doctor::create(['account_id' => $otherAccount->account_id, 'full_name' => 'Other doctor', 'license_num' => 'OTHER-MR']);
        $schedule = $this->schedule(['doctor_id' => $other->doctor_id, 'schedule_date' => '2026-11-19']);
        $appointment = Appointment::create(['patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $schedule->doctor_schedule_id, 'appointment_code' => 'APT-OTHER', 'status' => 'IN_PROGRESS']);
        $url = '/api/medical-records/from-appointment/'.$appointment->appointment_id;
        $this->postJson($url, ['initialDiagnosis' => 'Diagnosis'], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertContent('Doctor is not allowed to access this appointment');
        $record = $this->record(['doctor_id' => $other->doctor_id]);
        $this->putJson('/api/medical-records/'.$record->med_record_id, ['version' => 0], $this->auth('DOCTOR'))
            ->assertStatus(400)->assertContent('Doctor is not allowed to access this medical record');
        $this->doctor->update(['is_active' => 0]);
        $this->postJson($url, ['initialDiagnosis' => 'Diagnosis'], $this->auth('DOCTOR'))->assertNotFound()
            ->assertContent('Doctor profile not found for account: doctor@person-one.test');
        $this->postJson($url, ['initialDiagnosis' => 'Diagnosis'], $this->auth())->assertCreated()
            ->assertJsonPath('doctorId', $other->doctor_id);
    }

    public function test_creation_rolls_back_medical_record_when_billing_fails(): void
    {
        $billing = $this->createMock(MedicalRecordBillingService::class);
        $billing->expects($this->once())->method('initializePaymentRecord')->willThrowException(new \RuntimeException('Billing unavailable'));
        $this->app->instance(MedicalRecordBillingService::class, $billing);
        $appointment = $this->appointment();
        $this->postJson('/api/medical-records/from-appointment/'.$appointment->appointment_id,
            ['initialDiagnosis' => 'Diagnosis'], $this->auth('DOCTOR'))->assertStatus(500)
            ->assertContent('An unexpected error occurred: Billing unavailable');
        $this->assertSame(0, MedicalRecord::count());
        $this->assertSame(0, PaymentRecord::count());
    }

    public function test_integrity_failure_during_creation_is_reported_as_duplicate_and_rolled_back(): void
    {
        $this->app->bind(MedicalRecordBillingService::class, function ($app) {
            return new class($app->make(MedicalRecordRepository::class), $app->make(LabTestRequestRepository::class), $app->make(MedicalServiceRequestRepository::class), $app->make(PaymentRecordRepository::class)) extends MedicalRecordBillingService
            {
                public function initializePaymentRecord(?MedicalRecord $medicalRecord): void
                {
                    PaymentRecord::create(['med_record_id' => $medicalRecord->med_record_id, 'request_code' => null, 'total_price' => '0']);
                }
            };
        });
        $appointment = $this->appointment();
        $this->postJson('/api/medical-records/from-appointment/'.$appointment->appointment_id,
            ['initialDiagnosis' => 'Diagnosis'], $this->auth('DOCTOR'))->assertStatus(409)
            ->assertContent('Medical record already exists for appointment id: '.$appointment->appointment_id);
        $this->assertSame(0, MedicalRecord::count());
    }

    public function test_detail_preserves_missing_ownership_check_and_nullable_fields(): void
    {
        $record = $this->record();
        $this->getJson('/api/medical-records/'.$record->med_record_id, $this->auth('PATIENT'))->assertOk()
            ->assertJsonPath('clinicalConclusion', null)->assertJsonPath('conclusionType', null)
            ->assertJsonPath('updatedAt', null)->assertJsonPath('completedAt', null)->assertJsonPath('lockedAt', null);
        $this->getJson('/api/medical-records/999999', $this->auth('DOCTOR'))->assertNotFound()
            ->assertContent('Medical record not found with id: 999999');
    }

    public function test_list_filters_date_boundaries_status_doctor_and_order(): void
    {
        $first = $this->record(['created_at' => '2026-11-17 00:00:00']);
        $latest = $this->record(['created_at' => '2026-11-17 23:59:59']);
        $this->record(['created_at' => '2026-11-18 00:00:00']);
        $this->record(['created_at' => '2026-11-16 23:59:59']);
        $url = '/api/medical-records?date=2026-11-17&status=DRAFT&doctorId='.$this->doctor->doctor_id.'&patientId='.$this->patient->patient_id;
        $response = $this->getJson($url, $this->auth('DOCTOR'))->assertOk()->assertJsonCount(2);
        $this->assertSame([$latest->med_record_id, $first->med_record_id], array_column($response->json(), 'medicalRecordId'));
        $this->getJson('/api/medical-records?doctorId=999999', $this->auth('DOCTOR'))->assertOk()->assertExactJson([]);
    }

    public function test_list_applies_patient_authority_including_admin_quirk(): void
    {
        $own = $this->record();
        $other = Patient::create(['full_name' => 'Other patient']);
        $this->record(['patient_id' => $other->patient_id]);
        $this->patient->update(['account_id' => $this->account('PATIENT')->account_id, 'is_active' => 0]);
        $this->getJson('/api/medical-records', $this->auth('PATIENT'))->assertOk()->assertJsonCount(1)
            ->assertJsonPath('0.medicalRecordId', $own->med_record_id);
        $this->getJson('/api/medical-records?patientId='.$other->patient_id, $this->auth('PATIENT'))->assertStatus(400)
            ->assertContent("Patient is not allowed to access other patients' medical records");
        $this->getJson('/api/medical-records', $this->auth())->assertNotFound()
            ->assertContent('Patient profile not found for account: admin@person-one.test');
    }

    public function test_update_partial_null_stale_version_and_pending_requests(): void
    {
        $record = $this->record(['clinical_notes' => 'Keep notes']);
        $this->pending($record);
        Carbon::setTestNow('2026-11-17 10:00:00');
        $url = '/api/medical-records/'.$record->med_record_id;
        $this->putJson($url, ['version' => 0, 'initialDiagnosis' => 'Updated', 'clinicalNotes' => null,
            'conclusionType' => 'ADMISSION_REQUIRED'], $this->auth('DOCTOR'))->assertOk()
            ->assertJsonPath('initialDiagnosis', 'Updated')->assertJsonPath('clinicalNotes', 'Keep notes')
            ->assertJsonPath('status', 'DRAFT')->assertJsonPath('version', 1)->assertJsonPath('updatedAt', '2026-11-17T10:00:00');
        $this->putJson($url, ['version' => 0, 'initialDiagnosis' => 'Stale'], $this->auth('DOCTOR'))->assertStatus(409)
            ->assertContent('Data was changed by another transaction, please try again');
        $this->assertSame('Updated', $record->fresh()->initial_diagnosis);
        $this->putJson($url, ['version' => 1], $this->auth('DOCTOR'))->assertOk()->assertJsonPath('version', 1);
        app(MedicalRecordService::class)->validateEligibleForAdmission($record->med_record_id);
        $this->addToAssertionCount(1);
    }

    public function test_update_without_requests_auto_completes_using_real_workflow(): void
    {
        $record = $this->record();
        $this->putJson('/api/medical-records/'.$record->med_record_id, ['version' => 0, 'initialDiagnosis' => 'Updated'], $this->auth('DOCTOR'))
            ->assertOk()->assertJsonPath('status', 'COMPLETED')->assertJsonPath('completedAt', '2026-11-17T09:00:00');
        $this->assertSame(AppointmentStatus::COMPLETED, $record->appointment()->firstOrFail()->status);
        $this->assertSame(1, $record->appointment()->firstOrFail()->version_number);
    }

    public function test_update_returns_empty_diagnosis_but_persists_null(): void
    {
        $record = $this->record();
        $url = '/api/medical-records/'.$record->med_record_id;
        $this->putJson($url, ['version' => 0, 'initialDiagnosis' => ''], $this->auth('DOCTOR'))
            ->assertOk()->assertJsonPath('initialDiagnosis', '')->assertJsonPath('status', 'COMPLETED');
        $this->assertNull($record->fresh()->initial_diagnosis);
        $this->getJson($url, $this->auth('DOCTOR'))->assertOk()->assertJsonPath('initialDiagnosis', null);
    }

    public function test_complete_and_lock_lifecycle_updates_both_entities_and_rejects_locked_edits(): void
    {
        $record = $this->record();
        $url = '/api/medical-records/'.$record->med_record_id;
        $this->postJson($url.'/lock', [], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertContent('Only completed medical records can be locked');
        $this->pending($record);
        $this->postJson($url.'/complete', [], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertContent('All lab test and medical service requests must have results before completion');
        $this->assertSame(MedicalRecordStatus::DRAFT, $record->fresh()->status);
        LabTestRequest::where('med_record_id', $record->med_record_id)->update(['status' => 'RESULT_AVAILABLE']);
        $this->postJson($url.'/complete', [], $this->auth('DOCTOR'))->assertOk()->assertJsonPath('status', 'COMPLETED')
            ->assertJsonPath('version', 0)->assertJsonPath('updatedAt', null);
        $this->assertSame(1, $record->fresh()->version_number);
        $this->assertSame(1, $record->appointment()->firstOrFail()->version_number);
        $this->putJson($url, ['version' => 1, 'clinicalNotes' => 'Editable after completion'], $this->auth('DOCTOR'))->assertOk();
        $this->postJson($url.'/lock', [], $this->auth('DOCTOR'))->assertOk()->assertJsonPath('status', 'LOCKED')
            ->assertJsonPath('lockedAt', '2026-11-17T09:00:00');
        $this->putJson($url, ['version' => $record->fresh()->version_number], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertContent('Medical record is not editable');
        $this->postJson($url.'/complete', [], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertContent('Medical record is not editable');
    }

    public function test_appointment_conflict_rolls_back_complete_endpoint(): void
    {
        $record = $this->record();
        $repo = $this->createMock(AppointmentRepository::class);
        $repo->expects($this->once())->method('save')->willThrowException(new OptimisticLockException);
        $this->app->instance(AppointmentRepository::class, $repo);
        $this->postJson('/api/medical-records/'.$record->med_record_id.'/complete', [], $this->auth('DOCTOR'))->assertStatus(409);
        $record->refresh();
        $this->assertSame(MedicalRecordStatus::DRAFT, $record->status);
        $this->assertSame(0, $record->version_number);
        $this->assertNull($record->completed_at);
    }

    #[DataProvider('javaFlushCases')]
    public function test_response_metadata_matches_java_flush_timing(
        string $operation,
        bool $pending,
        bool $dirty,
        string $initialStatus,
        int $initialVersion,
        ?string $oldUpdatedAt,
        int $responseIncrement,
        int $storedIncrement,
        string $expectedStatus,
    ): void {
        // Observed with the original Java services, mapper, Spring transactions and Hibernate 7.2.4 on H2.
        Carbon::setTestNow('2026-11-17 10:00:00');
        $record = $this->record(['status' => $initialStatus, 'version_number' => $initialVersion,
            'updated_at' => $oldUpdatedAt]);
        if ($pending) {
            $this->pending($record);
        }
        MedicalRecord::updated(static function (): void {
            Carbon::setTestNow(now()->addSecond());
        });
        $url = '/api/medical-records/'.$record->med_record_id;
        if ($operation === 'update') {
            $body = ['version' => $initialVersion];
            if ($dirty) {
                $body['initialDiagnosis'] = 'Updated';
            }
            $response = $this->putJson($url, $body, $this->auth('DOCTOR'));
        } else {
            $response = $this->postJson($url.'/'.$operation, [], $this->auth('DOCTOR'));
        }
        $previousTime = $oldUpdatedAt === null ? null : str_replace(' ', 'T', $oldUpdatedAt);
        $responseTime = $operation === 'update' && $dirty ? '2026-11-17T10:00:00' : $previousTime;
        $storedTime = match ($storedIncrement) {
            0 => $previousTime,
            2 => '2026-11-17T10:00:01',
            default => '2026-11-17T10:00:00',
        };
        $response->assertOk()->assertJsonPath('version', $initialVersion + $responseIncrement)
            ->assertJsonPath('updatedAt', $responseTime)->assertJsonPath('status', $expectedStatus);
        $record->refresh();
        $this->assertSame($initialVersion + $storedIncrement, $record->version_number);
        $this->assertSame(MedicalRecordStatus::from($expectedStatus), $record->getAttribute('status'));
        $this->getJson($url, $this->auth('DOCTOR'))->assertOk()
            ->assertJsonPath('version', $initialVersion + $storedIncrement)->assertJsonPath('updatedAt', $storedTime);
        if ($operation === 'lock') {
            $response->assertJsonPath('lockedAt', '2026-11-17T10:00:00');
            $this->assertNotNull($record->locked_at);
        } elseif ($initialStatus === 'DRAFT' && $expectedStatus === 'COMPLETED') {
            $this->assertNotNull($response->json('completedAt'));
            $this->assertNotNull($record->completed_at);
            $this->assertSame(AppointmentStatus::COMPLETED, $record->appointment()->firstOrFail()->status);
        }
    }

    public static function javaFlushCases(): iterable
    {
        yield 'complete fresh' => ['complete', false, false, 'DRAFT', 0, null, 0, 1, 'COMPLETED'];
        yield 'complete historical' => ['complete', false, false, 'DRAFT', 5, '2026-01-02 03:04:05', 0, 1, 'COMPLETED'];
        yield 'lock fresh' => ['lock', false, false, 'COMPLETED', 0, null, 0, 1, 'LOCKED'];
        yield 'lock historical' => ['lock', false, false, 'COMPLETED', 5, '2026-01-02 03:04:05', 0, 1, 'LOCKED'];
        yield 'update pending dirty' => ['update', true, true, 'DRAFT', 0, null, 1, 1, 'DRAFT'];
        yield 'update pending no-op' => ['update', true, false, 'DRAFT', 0, null, 0, 0, 'DRAFT'];
        yield 'update auto-complete dirty' => ['update', false, true, 'DRAFT', 0, null, 1, 2, 'COMPLETED'];
        yield 'update auto-complete no-op' => ['update', false, false, 'DRAFT', 0, null, 0, 1, 'COMPLETED'];
        yield 'update completed dirty' => ['update', false, true, 'COMPLETED', 5, '2026-01-02 03:04:05', 1, 1, 'COMPLETED'];
    }

    public function test_validation_and_body_conversion_keep_distinct_error_shapes(): void
    {
        $appointment = $this->appointment();
        $url = '/api/medical-records/from-appointment/'.$appointment->appointment_id;
        $this->postJson($url, ['ignored' => true], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertExactJson(['initialDiagnosis' => 'Initial diagnosis must not be blank']);
        $this->postJson($url, ['initialDiagnosis' => str_repeat('x', 1001)], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertExactJson(['initialDiagnosis' => 'Initial diagnosis must not exceed 1000 characters']);
        $this->putJson('/api/medical-records/1', ['ignored' => true], $this->auth('DOCTOR'))->assertStatus(400)
            ->assertExactJson(['version' => 'Version must not be null']);
        foreach ([['version' => 'bad'], ['version' => 0, 'conclusionType' => 'INVALID']] as $body) {
            $this->putJson('/api/medical-records/1', $body, $this->auth('DOCTOR'))->assertStatus(400)
                ->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
        }
        $this->call('PUT', '/api/medical-records/1', [], [], [],
            ['HTTP_AUTHORIZATION' => $this->auth('DOCTOR')['Authorization'], 'CONTENT_TYPE' => 'application/json'], '{')
            ->assertStatus(400)->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
    }

    public function test_update_binds_id_and_validates_body_before_authorization(): void
    {
        $service = $this->createMock(MedicalRecordService::class);
        $service->expects($this->never())->method('update');
        $this->app->instance(MedicalRecordService::class, $service);

        $url = '/api/medical-records/';
        $headers = ['HTTP_AUTHORIZATION' => $this->auth('TECHNICIAN')['Authorization'], 'CONTENT_TYPE' => 'application/json'];

        $this->call('PUT', $url.'not-a-long', [], [], [], ['CONTENT_TYPE' => 'application/json'], '{')
            ->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->call('PUT', $url.'not-a-long', [], [], [], $headers, '{')
            ->assertStatus(500)
            ->assertContent("An unexpected error occurred: Method parameter 'id': Failed to convert value of type 'java.lang.String' to required type 'java.lang.Long'; For input string: \"not-a-long\"");
        $this->call('PUT', $url.'1', [], [], [], $headers, '{')
            ->assertBadRequest()->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
        $this->putJson($url.'1', ['version' => null], $this->auth('TECHNICIAN'))
            ->assertBadRequest()->assertExactJson(['version' => 'Version must not be null']);
        $this->putJson($url.'1', ['version' => 0], $this->auth('TECHNICIAN'))
            ->assertForbidden()->assertContent('You do not have permission to perform this action');
    }

    #[DataProvider('roleCases')]
    public function test_each_route_requires_token_and_preserves_role_matrix(string $role, bool $canRead, bool $canWrite): void
    {
        $record = $this->record();
        $id = $record->med_record_id;
        foreach ([['GET', '/api/medical-records'], ['GET', '/api/medical-records/'.$id],
            ['POST', '/api/medical-records/from-appointment/999999'], ['PUT', '/api/medical-records/'.$id],
            ['POST', '/api/medical-records/'.$id.'/complete'], ['POST', '/api/medical-records/'.$id.'/lock']] as [$method, $url]) {
            $body = $method === 'PUT' ? ['version' => 0] : ['initialDiagnosis' => 'Diagnosis'];
            $this->json($method, $url, $body)->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
            $allowed = $method === 'GET' ? $canRead : $canWrite;
            $response = $this->json($method, $url, $body, $this->auth($role));
            if (! $allowed) {
                $response->assertForbidden()->assertContent('You do not have permission to perform this action');
            } else {
                $this->assertNotContains($response->status(), [401, 403]);
            }
        }
    }

    public static function roleCases(): iterable
    {
        yield ['ADMIN', true, true];
        yield ['DOCTOR', true, true];
        yield ['PATIENT', true, false];
        yield ['RECEPTIONIST', true, false];
        yield ['PHARMACIST', true, false];
        yield ['TECHNICIAN', true, false];
        yield ['ACCOUNTANT', false, false];
    }

    public function test_invalid_query_and_path_types_return_java_general_error_status(): void
    {
        foreach (['/api/medical-records/bad', '/api/medical-records?patientId=bad',
            '/api/medical-records?status=bad', '/api/medical-records?date=2026-02-30'] as $url) {
            $response = $this->getJson($url, $this->auth('DOCTOR'))->assertStatus(500);
            $this->assertStringStartsWith('An unexpected error occurred: Method parameter', $response->getContent());
        }
    }
}
