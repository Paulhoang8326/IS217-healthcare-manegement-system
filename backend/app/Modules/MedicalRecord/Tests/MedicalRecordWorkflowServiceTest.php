<?php

namespace App\Modules\MedicalRecord\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\LabTestRequestStatus;
use App\Enums\MedicalRecordStatus;
use App\Enums\MedicalServiceRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\Account;
use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Models\MedicalServiceRequest;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Modules\MedicalRecord\Repositories\Workflow\AppointmentRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\LabTestRequestRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\MedicalRecordRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\MedicalServiceRequestRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\PaymentRecordRepository;
use App\Modules\MedicalRecord\Services\MedicalRecordWorkflowService;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\OptimisticLockException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Database\MySqlConnection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PDO;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class MedicalRecordWorkflowServiceTest extends TestCase
{
    use RefreshDatabase;

    private static ?PDO $fixturePdo = null;

    private Doctor $doctor;

    private Patient $patient;

    private DoctorSchedule $schedule;

    private int $sequence = 0;

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('MedicalRecord workflow tests require the dedicated healthcare_test MySQL database');
        }

        parent::setUp();
        self::$fixturePdo = DB::connection()->getPdo();
        Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00'));

        $role = Role::firstOrCreate(['role_name' => 'DOCTOR']);
        $account = Account::create(['email' => 'mr-workflow-doctor@test.local', 'role_id' => $role->role_id]);
        $this->doctor = Doctor::create([
            'account_id' => $account->account_id,
            'full_name' => 'Doctor Workflow',
            'license_num' => 'LIC-MR-WORKFLOW',
        ]);
        $this->patient = Patient::create(['full_name' => 'Patient Workflow', 'identity_num' => 'ID-MR-WORKFLOW']);
        $room = Room::create([
            'room_code' => 'ROOM-MR-WF',
            'room_type_id' => RoomType::create(['room_type_name' => 'Clinic Workflow'])->room_type_id,
            'branch_id' => Branch::create(['branch_name' => 'Branch Workflow', 'branch_address' => 'Address'])->branch_id,
        ]);
        $this->schedule = DoctorSchedule::create([
            'doctor_id' => $this->doctor->doctor_id,
            'room_id' => $room->room_id,
            'schedule_date' => '2026-11-18',
            'shift' => 'MORNING',
            'max_capacity' => 5,
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$fixturePdo !== null) {
            // Drop migrated tables before Shared tests run isolated table fixtures with the same names.
            $connection = new MySqlConnection(self::$fixturePdo, 'healthcare_test');
            $connection->getSchemaBuilder()->dropAllTables();
            $connection->disconnect();
            self::$fixturePdo = null;
            RefreshDatabaseState::$migrated = false;
        }
        parent::tearDownAfterClass();
    }

    public function test_validate_can_create_request_handles_null_unsaved_and_missing_medical_record(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        try {
            $service->validateCanCreateRequest(null);
            $this->fail('Expected ResourceNotFoundException for null medical record');
        } catch (ResourceNotFoundException $e) {
            $this->assertSame('Medical record not found', $e->getMessage());
        }

        try {
            $service->validateCanCreateRequest(new MedicalRecord(['status' => MedicalRecordStatus::DRAFT]));
            $this->fail('Expected ResourceNotFoundException for unsaved medical record');
        } catch (ResourceNotFoundException $e) {
            $this->assertSame('Medical record not found', $e->getMessage());
        }

        $deleted = $this->createMedicalRecord(MedicalRecordStatus::DRAFT);
        $deletedId = $deleted->med_record_id;
        DB::table('medical_record')->where('med_record_id', $deletedId)->delete();

        $this->expectException(ResourceNotFoundException::class);
        $this->expectExceptionMessage('Medical record not found with id: '.$deletedId);

        $service->validateCanCreateRequest($deleted);
    }

    #[DataProvider('medicalRecordStatusMatrix')]
    public function test_validate_can_create_request_allows_only_draft_inside_caller_transaction(MedicalRecordStatus $status): void
    {
        $service = app(MedicalRecordWorkflowService::class);
        $record = $this->createMedicalRecord($status);

        if ($status === MedicalRecordStatus::DRAFT) {
            DB::transaction(function () use ($service, $record): void {
                $service->validateCanCreateRequest($record);
            });
            $this->addToAssertionCount(1);

            return;
        }

        $this->expectException(BusinessException::class);
        $this->expectExceptionMessage('Requests can only be created while medical record is DRAFT');

        DB::transaction(function () use ($service, $record): void {
            $service->validateCanCreateRequest($record);
        });
    }

    public function test_validate_can_update_request_handles_null_unsaved_and_missing_medical_record(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        try {
            $service->validateCanUpdateRequest(null);
            $this->fail('Expected ResourceNotFoundException for null medical record');
        } catch (ResourceNotFoundException $e) {
            $this->assertSame('Medical record not found', $e->getMessage());
        }

        try {
            $service->validateCanUpdateRequest(new MedicalRecord(['status' => MedicalRecordStatus::IN_PROGRESS]));
            $this->fail('Expected ResourceNotFoundException for unsaved medical record');
        } catch (ResourceNotFoundException $e) {
            $this->assertSame('Medical record not found', $e->getMessage());
        }

        $deleted = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        $deletedId = $deleted->med_record_id;
        DB::table('medical_record')->where('med_record_id', $deletedId)->delete();

        $this->expectException(ResourceNotFoundException::class);
        $this->expectExceptionMessage('Medical record not found with id: '.$deletedId);

        $service->validateCanUpdateRequest($deleted);
    }

    #[DataProvider('medicalRecordStatusMatrix')]
    public function test_validate_can_update_request_checks_in_progress_before_invoice_existence(MedicalRecordStatus $status): void
    {
        $service = app(MedicalRecordWorkflowService::class);
        // Deliberately omit PaymentRecord to prove status check runs before invoice lookup.
        $record = $this->createMedicalRecord($status);

        if ($status !== MedicalRecordStatus::IN_PROGRESS) {
            $this->expectException(BusinessException::class);
            $this->expectExceptionMessage('Requests can only be updated after medical record payment is recorded');

            DB::transaction(function () use ($service, $record): void {
                $service->validateCanUpdateRequest($record);
            });
        }

        $this->expectException(ResourceNotFoundException::class);
        $this->expectExceptionMessage('Medical record payment record not found for id: '.$record->med_record_id);

        DB::transaction(function () use ($service, $record): void {
            $service->validateCanUpdateRequest($record);
        });
    }

    #[DataProvider('paymentStatusUpdateMatrix')]
    public function test_validate_can_update_request_requires_paid_invoice(PaymentStatus $paymentStatus, bool $shouldPass): void
    {
        $service = app(MedicalRecordWorkflowService::class);
        $record = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '100000.00',
            'received_amount' => $paymentStatus === PaymentStatus::PAID ? '100000.00' : ($paymentStatus === PaymentStatus::PARTIAL ? '50000.00' : '0.00'),
            'payment_status' => $paymentStatus,
        ]);

        if (! $shouldPass) {
            $this->expectException(BusinessException::class);
            $this->expectExceptionMessage('Medical record must be fully paid before updating requests');
        }

        DB::transaction(function () use ($service, $record): void {
            $service->validateCanUpdateRequest($record);
        });
        $this->addToAssertionCount(1);
    }

    /** @return iterable<string, array{0: PaymentStatus, 1: bool}> */
    public static function paymentStatusUpdateMatrix(): iterable
    {
        yield 'UNPAID invoice rejected' => [PaymentStatus::UNPAID, false];
        yield 'PARTIAL invoice rejected' => [PaymentStatus::PARTIAL, false];
        yield 'PAID invoice allowed' => [PaymentStatus::PAID, true];
    }

    public function test_validate_methods_preserve_caller_transaction_scope_and_payment_query_has_no_for_update(): void
    {
        $service = app(MedicalRecordWorkflowService::class);
        $record = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '100000.00',
            'received_amount' => '100000.00',
            'payment_status' => PaymentStatus::PAID,
        ]);

        // Inside caller transaction: validate methods do not open nested transactions, and payment_record is read without FOR UPDATE.
        $baseLevel = DB::transactionLevel();
        DB::transaction(function () use ($service, $record, $baseLevel): void {
            $callerLevel = DB::transactionLevel();
            $this->assertSame($baseLevel + 1, $callerLevel);

            DB::flushQueryLog();
            DB::enableQueryLog();
            $service->validateCanUpdateRequest($record);
            $queries = array_map(static fn (array $entry): string => strtolower($entry['query']), DB::getQueryLog());
            DB::disableQueryLog();

            $this->assertSame($callerLevel, DB::transactionLevel());
            $this->assertNotEmpty(array_filter(
                $queries,
                static fn (string $sql): bool => str_contains($sql, 'from `medical_record`') && str_contains($sql, 'for update'),
            ));
            $paymentQueries = array_values(array_filter(
                $queries,
                static fn (string $sql): bool => str_contains($sql, 'from `payment_record`'),
            ));
            $this->assertCount(1, $paymentQueries);
            $this->assertFalse(str_contains($paymentQueries[0], 'for update'));
        });

        $this->assertSame($baseLevel, DB::transactionLevel());
    }

    #[DataProvider('medicalRecordStatusMatrix')]
    public function test_validate_ready_to_complete_status_matrix_without_requests(MedicalRecordStatus $status): void
    {
        $service = app(MedicalRecordWorkflowService::class);
        $record = $this->createMedicalRecord($status);

        if ($status === MedicalRecordStatus::DRAFT || $status === MedicalRecordStatus::IN_PROGRESS) {
            $service->validateReadyToComplete($record);
            $this->addToAssertionCount(1);

            return;
        }

        $this->expectException(BusinessException::class);
        $this->expectExceptionMessage('Only in-progress or draft medical records can be completed');

        $service->validateReadyToComplete($record);
    }

    public function test_validate_ready_to_complete_request_combinations_and_unsaved_null_id(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        // Derived query with med_record_id = NULL returns 0 on NOT NULL schema, matching Spring Data JPA IS NULL.
        $unsavedDraft = new MedicalRecord(['status' => MedicalRecordStatus::DRAFT]);
        $service->validateReadyToComplete($unsavedDraft);
        $this->addToAssertionCount(1);

        // Lab-only pending vs RESULT_AVAILABLE.
        $labOnly = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        $lab = $this->createLabTestRequest($labOnly, LabTestRequestStatus::NOT_COLLECTED);
        try {
            $service->validateReadyToComplete($labOnly);
            $this->fail('Expected BusinessException for pending lab request');
        } catch (BusinessException $e) {
            $this->assertSame('All lab test and medical service requests must have results before completion', $e->getMessage());
        }
        $lab->setAttribute('status', LabTestRequestStatus::RESULT_AVAILABLE);
        $lab->save();
        $service->validateReadyToComplete($labOnly);

        // Service-only pending vs RESULT_AVAILABLE.
        $serviceOnly = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        $svc = $this->createMedicalServiceRequest($serviceOnly, MedicalServiceRequestStatus::SAMPLE_COLLECTED);
        try {
            $service->validateReadyToComplete($serviceOnly);
            $this->fail('Expected BusinessException for pending service request');
        } catch (BusinessException $e) {
            $this->assertSame('All lab test and medical service requests must have results before completion', $e->getMessage());
        }
        $svc->setAttribute('status', MedicalServiceRequestStatus::RESULT_AVAILABLE);
        $svc->save();
        $service->validateReadyToComplete($serviceOnly);

        // Mixed lab + service + unrelated record pending requests.
        $both = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        $otherRecord = $this->createMedicalRecord(MedicalRecordStatus::DRAFT);
        $this->createLabTestRequest($otherRecord, LabTestRequestStatus::NOT_COLLECTED);
        $this->createLabTestRequest($both, LabTestRequestStatus::RESULT_AVAILABLE);
        $bothService = $this->createMedicalServiceRequest($both, MedicalServiceRequestStatus::NOT_COLLECTED);

        try {
            $service->validateReadyToComplete($both);
            $this->fail('Expected BusinessException when one service request is incomplete');
        } catch (BusinessException $e) {
            $this->assertSame('All lab test and medical service requests must have results before completion', $e->getMessage());
        }

        $bothService->setAttribute('status', MedicalServiceRequestStatus::RESULT_AVAILABLE);
        $bothService->save();
        $service->validateReadyToComplete($both);
        $this->addToAssertionCount(1);
    }

    public function test_complete_if_ready_throws_resource_not_found_for_missing_medical_record(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        $this->expectException(ResourceNotFoundException::class);
        $this->expectExceptionMessage('Medical record not found with id: 999999');

        $service->completeIfReady(999999);
    }

    public function test_complete_if_ready_returns_without_modifying_data_when_not_ready_or_outside_editable_states(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        $draftWithPendingLab = $this->createMedicalRecord(MedicalRecordStatus::DRAFT, AppointmentStatus::IN_PROGRESS);
        $this->createLabTestRequest($draftWithPendingLab, LabTestRequestStatus::NOT_COLLECTED);

        $inProgressWithPendingService = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS, AppointmentStatus::IN_PROGRESS);
        $this->createMedicalServiceRequest($inProgressWithPendingService, MedicalServiceRequestStatus::SAMPLE_COLLECTED);

        $earlier = Carbon::parse('2026-11-17 08:00:00');
        $alreadyCompleted = $this->createMedicalRecord(
            MedicalRecordStatus::COMPLETED,
            AppointmentStatus::IN_PROGRESS,
            ['completed_at' => $earlier],
        );
        $lockedRecord = $this->createMedicalRecord(MedicalRecordStatus::LOCKED, AppointmentStatus::IN_PROGRESS);

        Carbon::setTestNow(Carbon::parse('2026-11-17 10:00:00'));

        foreach ([$draftWithPendingLab, $inProgressWithPendingService, $alreadyCompleted, $lockedRecord] as $record) {
            $service->completeIfReady($record->med_record_id);
        }

        $draftWithPendingLab->refresh();
        $this->assertSame(MedicalRecordStatus::DRAFT, $draftWithPendingLab->status);
        $this->assertNull($draftWithPendingLab->completed_at);
        $this->assertNull($draftWithPendingLab->updated_at);
        $this->assertSame(0, $draftWithPendingLab->version_number);
        $this->assertSame(AppointmentStatus::IN_PROGRESS, $draftWithPendingLab->appointment->status);
        $this->assertNull($draftWithPendingLab->appointment->updated_at);
        $this->assertSame(0, $draftWithPendingLab->appointment->version_number);

        $inProgressWithPendingService->refresh();
        $this->assertSame(MedicalRecordStatus::IN_PROGRESS, $inProgressWithPendingService->status);
        $this->assertNull($inProgressWithPendingService->completed_at);
        $this->assertNull($inProgressWithPendingService->updated_at);
        $this->assertSame(0, $inProgressWithPendingService->version_number);

        $alreadyCompleted->refresh();
        $this->assertSame(MedicalRecordStatus::COMPLETED, $alreadyCompleted->status);
        $this->assertSame($earlier->format('Y-m-d H:i:s'), $alreadyCompleted->getAttribute('completed_at')->format('Y-m-d H:i:s'));
        $this->assertNull($alreadyCompleted->updated_at);
        $this->assertSame(0, $alreadyCompleted->version_number);
        $this->assertSame(AppointmentStatus::IN_PROGRESS, $alreadyCompleted->appointment->status);
        $this->assertSame(0, $alreadyCompleted->appointment->version_number);

        $lockedRecord->refresh();
        $this->assertSame(MedicalRecordStatus::LOCKED, $lockedRecord->status);
        $this->assertNull($lockedRecord->updated_at);
        $this->assertSame(0, $lockedRecord->version_number);
    }

    public function test_complete_if_ready_updates_medical_record_and_appointment_from_draft_and_in_progress(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        // QUIRK QN-07: DRAFT with 0 requests and no payment still auto-completes MR + Appointment.
        $draftEmpty = $this->createMedicalRecord(MedicalRecordStatus::DRAFT, AppointmentStatus::IN_PROGRESS);

        // IN_PROGRESS with all lab + service requests RESULT_AVAILABLE.
        $inProgressReady = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS, AppointmentStatus::IN_PROGRESS);
        $this->createLabTestRequest($inProgressReady, LabTestRequestStatus::RESULT_AVAILABLE);
        $this->createMedicalServiceRequest($inProgressReady, MedicalServiceRequestStatus::RESULT_AVAILABLE);

        Carbon::setTestNow(Carbon::parse('2026-11-17 09:45:00'));
        $service->completeIfReady($draftEmpty->med_record_id);
        $service->completeIfReady($inProgressReady->med_record_id);

        foreach ([$draftEmpty, $inProgressReady] as $record) {
            $record->refresh();
            $appointment = $record->appointment()->firstOrFail();

            $this->assertSame(MedicalRecordStatus::COMPLETED, $record->status);
            $this->assertSame('2026-11-17 09:45:00', $record->getAttribute('completed_at')->format('Y-m-d H:i:s'));
            $this->assertSame('2026-11-17 09:45:00', $record->getAttribute('updated_at')->format('Y-m-d H:i:s'));
            $this->assertSame(1, $record->version_number);

            $this->assertSame(AppointmentStatus::COMPLETED, $appointment->status);
            $this->assertSame('2026-11-17 09:45:00', $appointment->getAttribute('updated_at')->format('Y-m-d H:i:s'));
            $this->assertSame(1, $appointment->version_number);
        }
    }

    public function test_complete_if_ready_skips_appointment_version_and_timestamp_when_already_completed(): void
    {
        $service = app(MedicalRecordWorkflowService::class);
        $record = $this->createMedicalRecord(
            MedicalRecordStatus::IN_PROGRESS,
            AppointmentStatus::COMPLETED,
            [],
            ['version_number' => 2],
        );
        $this->createLabTestRequest($record, LabTestRequestStatus::RESULT_AVAILABLE);

        Carbon::setTestNow(Carbon::parse('2026-11-17 11:00:00'));
        $service->completeIfReady($record->med_record_id);

        $record->refresh();
        $appointment = $record->appointment()->firstOrFail();

        $this->assertSame(MedicalRecordStatus::COMPLETED, $record->status);
        $this->assertSame(1, $record->version_number);
        $this->assertSame('2026-11-17 11:00:00', $record->getAttribute('completed_at')->format('Y-m-d H:i:s'));

        $this->assertSame(AppointmentStatus::COMPLETED, $appointment->status);
        $this->assertSame(2, $appointment->version_number);
        $this->assertNull($appointment->updated_at);
    }

    public function test_complete_if_ready_rolls_back_both_entities_on_caller_exception_or_optimistic_conflict(): void
    {
        $service = app(MedicalRecordWorkflowService::class);

        // 1. Caller rollback must revert both MR and Appointment.
        $callerRecord = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS, AppointmentStatus::IN_PROGRESS);
        try {
            DB::transaction(function () use ($service, $callerRecord): void {
                $service->completeIfReady($callerRecord->med_record_id);
                throw new RuntimeException('Simulated caller failure');
            });
        } catch (RuntimeException $e) {
            $this->assertSame('Simulated caller failure', $e->getMessage());
        }
        $callerRecord->refresh();
        $this->assertSame(MedicalRecordStatus::IN_PROGRESS, $callerRecord->status);
        $this->assertNull($callerRecord->completed_at);
        $this->assertSame(0, $callerRecord->version_number);
        $this->assertSame(AppointmentStatus::IN_PROGRESS, $callerRecord->appointment->status);
        $this->assertSame(0, $callerRecord->appointment->version_number);

        // 2. Stale MedicalRecord version leaves Appointment untouched.
        $staleMrRecord = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS, AppointmentStatus::IN_PROGRESS);
        $staleMr = $staleMrRecord->fresh();
        DB::table('medical_record')->where('med_record_id', $staleMrRecord->med_record_id)->update(['version_number' => 1]);

        $staleMrRepo = new class($staleMr) extends MedicalRecordRepository
        {
            public function __construct(private MedicalRecord $stale) {}

            public function findByIdForUpdate(int $medicalRecordId): MedicalRecord
            {
                return $this->stale;
            }
        };
        $mrConflictService = new MedicalRecordWorkflowService(
            $staleMrRepo,
            app(LabTestRequestRepository::class),
            app(MedicalServiceRequestRepository::class),
            app(PaymentRecordRepository::class),
            app(AppointmentRepository::class),
        );

        try {
            $mrConflictService->completeIfReady($staleMrRecord->med_record_id);
            $this->fail('Expected OptimisticLockException on stale MedicalRecord');
        } catch (OptimisticLockException) {
            $staleMrRecord->refresh();
            $this->assertSame(MedicalRecordStatus::IN_PROGRESS, $staleMrRecord->status);
            $this->assertSame(1, $staleMrRecord->version_number);
            $this->assertSame(AppointmentStatus::IN_PROGRESS, $staleMrRecord->appointment->status);
            $this->assertSame(0, $staleMrRecord->appointment->version_number);
        }

        // 3. Stale Appointment version rolls back MedicalRecord so neither entity is half-updated.
        $staleApptRecord = $this->createMedicalRecord(MedicalRecordStatus::IN_PROGRESS, AppointmentStatus::IN_PROGRESS);
        $staleAppointment = $staleApptRecord->appointment()->firstOrFail()->fresh();
        DB::table('appointment')->where('appointment_id', $staleAppointment->appointment_id)->update(['version_number' => 1]);

        $staleApptRepo = new class($staleAppointment) extends AppointmentRepository
        {
            public function __construct(private Appointment $stale) {}

            public function findById(int $appointmentId): Appointment
            {
                return $this->stale;
            }
        };
        $apptConflictService = new MedicalRecordWorkflowService(
            app(MedicalRecordRepository::class),
            app(LabTestRequestRepository::class),
            app(MedicalServiceRequestRepository::class),
            app(PaymentRecordRepository::class),
            $staleApptRepo,
        );

        try {
            $apptConflictService->completeIfReady($staleApptRecord->med_record_id);
            $this->fail('Expected OptimisticLockException on stale Appointment');
        } catch (OptimisticLockException) {
            $staleApptRecord->refresh();
            $this->assertSame(MedicalRecordStatus::IN_PROGRESS, $staleApptRecord->status);
            $this->assertNull($staleApptRecord->completed_at);
            $this->assertSame(0, $staleApptRecord->version_number);
            $this->assertSame(AppointmentStatus::IN_PROGRESS, $staleApptRecord->appointment->status);
            $this->assertSame(1, $staleApptRecord->appointment->version_number);
        }
    }

    /** @return iterable<string, array{0: MedicalRecordStatus}> */
    public static function medicalRecordStatusMatrix(): iterable
    {
        yield 'DRAFT' => [MedicalRecordStatus::DRAFT];
        yield 'IN_PROGRESS' => [MedicalRecordStatus::IN_PROGRESS];
        yield 'COMPLETED' => [MedicalRecordStatus::COMPLETED];
        yield 'LOCKED' => [MedicalRecordStatus::LOCKED];
    }

    private function createMedicalRecord(
        MedicalRecordStatus $status,
        AppointmentStatus $appointmentStatus = AppointmentStatus::IN_PROGRESS,
        array $recordOverrides = [],
        array $appointmentOverrides = [],
    ): MedicalRecord {
        $this->sequence++;
        $appointment = Appointment::create($appointmentOverrides + [
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule->doctor_schedule_id,
            'appointment_code' => 'APT-WF-'.$this->sequence,
            'status' => $appointmentStatus,
        ]);

        return MedicalRecord::create($recordOverrides + [
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id,
            'initial_diagnosis' => 'Workflow diagnosis',
            'status' => $status,
        ]);
    }

    private function createLabTestRequest(MedicalRecord $record, LabTestRequestStatus $status): LabTestRequest
    {
        $this->sequence++;

        return LabTestRequest::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'LTR-WF-'.$this->sequence,
            'status' => $status,
            'payment_status' => PaymentStatus::UNPAID,
        ]);
    }

    private function createMedicalServiceRequest(MedicalRecord $record, MedicalServiceRequestStatus $status): MedicalServiceRequest
    {
        $this->sequence++;

        return MedicalServiceRequest::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MSR-WF-'.$this->sequence,
            'status' => $status,
            'payment_status' => PaymentStatus::UNPAID,
        ]);
    }
}
