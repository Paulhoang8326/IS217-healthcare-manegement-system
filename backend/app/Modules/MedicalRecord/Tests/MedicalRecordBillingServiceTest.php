<?php

namespace App\Modules\MedicalRecord\Tests;

use App\Enums\LabTestRequestStatus;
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
use App\Modules\MedicalRecord\Repositories\LabTestRequestRepository;
use App\Modules\MedicalRecord\Repositories\MedicalRecordRepository;
use App\Modules\MedicalRecord\Repositories\MedicalServiceRequestRepository;
use App\Modules\MedicalRecord\Repositories\PaymentRecordRepository;
use App\Modules\MedicalRecord\Services\MedicalRecordBillingService;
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

class MedicalRecordBillingServiceTest extends TestCase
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
            throw new RuntimeException('MedicalRecord billing tests require the dedicated healthcare_test MySQL database');
        }

        parent::setUp();
        self::$fixturePdo = DB::connection()->getPdo();
        Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00'));

        $role = Role::firstOrCreate(['role_name' => 'DOCTOR']);
        $account = Account::create(['email' => 'mr-billing-doctor@test.local', 'role_id' => $role->role_id]);
        $this->doctor = Doctor::create([
            'account_id' => $account->account_id,
            'full_name' => 'Doctor Billing',
            'license_num' => 'LIC-MR-BILLING',
        ]);
        $this->patient = Patient::create(['full_name' => 'Patient Billing', 'identity_num' => 'ID-MR-BILLING']);
        $room = Room::create([
            'room_code' => 'ROOM-MR-BILLING',
            'room_type_id' => RoomType::create(['room_type_name' => 'Clinic Billing'])->room_type_id,
            'branch_id' => Branch::create(['branch_name' => 'Branch Billing', 'branch_address' => 'Address'])->branch_id,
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
            // Remove migrated tables before Shared tests create their isolated tables with the same names.
            $connection = new MySqlConnection(self::$fixturePdo, 'healthcare_test');
            $connection->getSchemaBuilder()->dropAllTables();
            $connection->disconnect();
            self::$fixturePdo = null;
            RefreshDatabaseState::$migrated = false;
        }
        parent::tearDownAfterClass();
    }

    public function test_initialize_payment_record_ignores_null_or_unsaved_medical_record(): void
    {
        $service = app(MedicalRecordBillingService::class);

        $service->initializePaymentRecord(null);
        $service->initializePaymentRecord(new MedicalRecord(['total_price' => '100000.00']));

        $this->assertSame(0, PaymentRecord::count());
    }

    public function test_initialize_payment_record_creates_unpaid_invoice_and_defaults_null_total(): void
    {
        $service = app(MedicalRecordBillingService::class);

        $pricedRecord = $this->createMedicalRecord(['total_price' => '150000.50']);
        $service->initializePaymentRecord($pricedRecord);

        $pricedPayment = PaymentRecord::where('med_record_id', $pricedRecord->med_record_id)->firstOrFail();
        $this->assertSame('MR-'.$pricedRecord->med_record_id, $pricedPayment->request_code);
        $this->assertSame('150000.50', $pricedPayment->total_price);
        $this->assertSame('0.00', $pricedPayment->received_amount);
        $this->assertSame(PaymentStatus::UNPAID, $pricedPayment->payment_status);
        $this->assertNull($pricedPayment->appointment_id);
        $this->assertNull($pricedPayment->prescription_id);
        $this->assertSame('2026-11-17 09:00:00', $pricedPayment->getAttribute('created_at')->format('Y-m-d H:i:s'));
        $this->assertNull($pricedPayment->updated_at);
        $this->assertNull($pricedPayment->paid_at);

        $nullPriceRecord = $this->createMedicalRecord();
        $nullPriceRecord->setAttribute('total_price', null);
        $service->initializePaymentRecord($nullPriceRecord);

        $nullPayment = PaymentRecord::where('med_record_id', $nullPriceRecord->med_record_id)->firstOrFail();
        $this->assertSame('0.00', $nullPayment->total_price);
        $this->assertSame(PaymentStatus::UNPAID, $nullPayment->payment_status);
    }

    public function test_initialize_payment_record_does_not_duplicate_or_overwrite_existing_invoice(): void
    {
        $service = app(MedicalRecordBillingService::class);
        $record = $this->createMedicalRecord(['total_price' => '200000.00']);

        $existing = PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '250000.00',
            'received_amount' => '50000.00',
            'payment_status' => PaymentStatus::PARTIAL,
        ]);

        $service->initializePaymentRecord($record);

        $this->assertSame(1, PaymentRecord::where('med_record_id', $record->med_record_id)->count());
        $existing->refresh();
        $this->assertSame('250000.00', $existing->total_price);
        $this->assertSame('50000.00', $existing->received_amount);
        $this->assertSame(PaymentStatus::PARTIAL, $existing->payment_status);
    }

    public function test_sync_billing_throws_resource_not_found_when_medical_record_does_not_exist(): void
    {
        $service = app(MedicalRecordBillingService::class);

        $this->expectException(ResourceNotFoundException::class);
        $this->expectExceptionMessage('Medical record not found with id: 999999');

        $service->syncBilling(999999);
    }

    public function test_sync_billing_sums_all_lab_and_service_requests_and_creates_missing_invoice(): void
    {
        $service = app(MedicalRecordBillingService::class);
        $record = $this->createMedicalRecord(['total_price' => '0.00']);
        $otherRecord = $this->createMedicalRecord(['total_price' => '0.00']);

        $this->createLabTestRequest($record, '100000.25', LabTestRequestStatus::NOT_COLLECTED);
        $this->createLabTestRequest($record, '50000.50', LabTestRequestStatus::SAMPLE_COLLECTED);
        $this->createLabTestRequest($record, null, LabTestRequestStatus::RESULT_AVAILABLE);

        $this->createMedicalServiceRequest($record, '200000.10', MedicalServiceRequestStatus::NOT_COLLECTED);
        $this->createMedicalServiceRequest($record, '49100.15', MedicalServiceRequestStatus::RESULT_AVAILABLE);

        // Other record requests must be excluded from this record's billing total.
        $this->createLabTestRequest($otherRecord, '999999.00', LabTestRequestStatus::NOT_COLLECTED);

        Carbon::setTestNow(Carbon::parse('2026-11-17 09:30:00'));
        $service->syncBilling($record->med_record_id);

        $record->refresh();
        $this->assertSame('399101.00', $record->total_price);
        $this->assertSame(1, $record->version_number);
        $this->assertSame('2026-11-17 09:30:00', $record->getAttribute('updated_at')->format('Y-m-d H:i:s'));

        $payment = PaymentRecord::where('med_record_id', $record->med_record_id)->firstOrFail();
        $this->assertSame('MR-'.$record->med_record_id, $payment->request_code);
        $this->assertSame('399101.00', $payment->total_price);
        $this->assertSame('0.00', $payment->received_amount);
        $this->assertSame(PaymentStatus::UNPAID, $payment->payment_status);
        $this->assertSame('2026-11-17 09:30:00', $payment->getAttribute('created_at')->format('Y-m-d H:i:s'));
        $this->assertNull($payment->updated_at);
        $this->assertNull($payment->paid_at);
    }

    #[DataProvider('paymentStatusCases')]
    public function test_sync_billing_resolves_payment_status_and_preserves_paid_at(
        ?string $labPrice,
        string $receivedAmount,
        PaymentStatus $expectedStatus,
    ): void {
        $service = app(MedicalRecordBillingService::class);
        $record = $this->createMedicalRecord(['total_price' => '150000.00']);

        $paidAt = Carbon::parse('2026-11-17 08:45:00');
        PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '150000.00',
            'received_amount' => $receivedAmount,
            'payment_status' => PaymentStatus::PAID,
            'paid_at' => $paidAt,
        ]);

        if ($labPrice !== null) {
            $this->createLabTestRequest($record, $labPrice, LabTestRequestStatus::NOT_COLLECTED);
        }

        $service->syncBilling($record->med_record_id);

        $payment = PaymentRecord::where('med_record_id', $record->med_record_id)->firstOrFail();
        $this->assertSame($labPrice ?? '0.00', $payment->total_price);
        $this->assertSame($expectedStatus, $payment->payment_status);
        $this->assertSame($paidAt->format('Y-m-d H:i:s'), $payment->getAttribute('paid_at')->format('Y-m-d H:i:s'));
    }

    /** @return iterable<string, array{0: ?string, 1: string, 2: PaymentStatus}> */
    public static function paymentStatusCases(): iterable
    {
        yield 'zero expected and zero received' => [null, '0.00', PaymentStatus::UNPAID];
        yield 'zero expected with positive received stays unpaid' => [null, '50000.00', PaymentStatus::UNPAID];
        yield 'positive expected with zero received' => ['150000.00', '0.00', PaymentStatus::UNPAID];
        yield 'partial payment' => ['150000.00', '50000.00', PaymentStatus::PARTIAL];
        yield 'exact payment' => ['150000.00', '150000.00', PaymentStatus::PAID];
        yield 'overpayment' => ['150000.00', '200000.00', PaymentStatus::PAID];
    }

    public function test_sync_billing_skips_dirty_updates_when_amount_and_status_are_unchanged(): void
    {
        $service = app(MedicalRecordBillingService::class);
        $record = $this->createMedicalRecord(['total_price' => '100000.00']);
        $this->createLabTestRequest($record, '100000.00', LabTestRequestStatus::NOT_COLLECTED);

        $payment = PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '100000.00',
            'received_amount' => '0.00',
            'payment_status' => PaymentStatus::UNPAID,
        ]);

        Carbon::setTestNow(Carbon::parse('2026-11-17 10:00:00'));
        $service->syncBilling($record->med_record_id);

        $record->refresh();
        $payment->refresh();
        $this->assertSame(0, $record->version_number);
        $this->assertNull($record->updated_at);
        $this->assertNull($payment->updated_at);

        // When total_price in DB is NULL and computed total is 0.00, the record is dirty and must update.
        $nullPriceRecord = $this->createMedicalRecord();
        DB::table('medical_record')->where('med_record_id', $nullPriceRecord->med_record_id)->update(['total_price' => null]);

        Carbon::setTestNow(Carbon::parse('2026-11-17 10:05:00'));
        $service->syncBilling($nullPriceRecord->med_record_id);

        $nullPriceRecord->refresh();
        $this->assertSame('0.00', $nullPriceRecord->total_price);
        $this->assertSame(1, $nullPriceRecord->version_number);
        $this->assertSame('2026-11-17 10:05:00', $nullPriceRecord->getAttribute('updated_at')->format('Y-m-d H:i:s'));
    }

    public function test_medical_record_repository_throws_optimistic_lock_on_stale_version(): void
    {
        $repository = app(MedicalRecordRepository::class);
        $record = $this->createMedicalRecord(['total_price' => '100000.00']);
        $stale = $record->fresh();

        $record->setAttribute('total_price', '150000.00');
        $repository->save($record);

        $stale->setAttribute('total_price', '200000.00');
        try {
            $repository->save($stale);
            $this->fail('Expected OptimisticLockException');
        } catch (OptimisticLockException) {
            $this->assertSame('150000.00', $record->fresh()->total_price);
            $this->assertSame(1, $record->fresh()->version_number);
        }
    }

    public function test_sync_billing_propagates_optimistic_lock_exception_when_locked_version_is_stale(): void
    {
        $record = $this->createMedicalRecord(['total_price' => '0.00']);
        $this->createLabTestRequest($record, '50000.00', LabTestRequestStatus::NOT_COLLECTED);
        $stale = $record->fresh();

        DB::table('medical_record')
            ->where('med_record_id', $record->med_record_id)
            ->update(['version_number' => 1]);

        $medicalRecordRepo = new class($stale) extends MedicalRecordRepository
        {
            public function __construct(private MedicalRecord $stale) {}

            public function findByIdForUpdate(int $medicalRecordId): MedicalRecord
            {
                return $this->stale;
            }
        };

        $service = new MedicalRecordBillingService(
            $medicalRecordRepo,
            app(LabTestRequestRepository::class),
            app(MedicalServiceRequestRepository::class),
            app(PaymentRecordRepository::class),
        );

        $this->expectException(OptimisticLockException::class);

        $service->syncBilling($record->med_record_id);
    }

    public function test_sync_billing_participates_in_caller_transaction_for_rollback_and_payment_flow(): void
    {
        $service = app(MedicalRecordBillingService::class);
        $record = $this->createMedicalRecord(['total_price' => '0.00']);
        $service->initializePaymentRecord($record);

        // Caller failure must roll back syncBilling writes.
        try {
            DB::transaction(function () use ($service, $record): void {
                $this->createLabTestRequest($record, '75000.00', LabTestRequestStatus::NOT_COLLECTED);
                $service->syncBilling($record->med_record_id);
                throw new RuntimeException('Simulated caller failure');
            });
        } catch (RuntimeException $e) {
            $this->assertSame('Simulated caller failure', $e->getMessage());
        }

        $record->refresh();
        $payment = PaymentRecord::where('med_record_id', $record->med_record_id)->firstOrFail();
        $this->assertSame('0.00', $record->total_price);
        $this->assertSame(0, $record->version_number);
        $this->assertSame('0.00', $payment->total_price);
        $this->assertSame(PaymentStatus::UNPAID, $payment->payment_status);

        // Matches PaymentRecordServiceImpl#recordMedicalRecordCashPayment: syncBilling runs before locking and settling payment.
        DB::transaction(function () use ($service, $record): void {
            $this->createLabTestRequest($record, '125000.00', LabTestRequestStatus::NOT_COLLECTED);
            $service->syncBilling($record->med_record_id);

            $lockedPayment = PaymentRecord::where('med_record_id', $record->med_record_id)->lockForUpdate()->firstOrFail();
            $lockedPayment->setAttribute('received_amount', $lockedPayment->getAttribute('total_price'));
            $lockedPayment->setAttribute('payment_status', PaymentStatus::PAID);
            $lockedPayment->setAttribute('paid_at', now());
            $lockedPayment->save();
        });

        $payment->refresh();
        $this->assertSame('125000.00', $payment->total_price);
        $this->assertSame('125000.00', $payment->received_amount);
        $this->assertSame(PaymentStatus::PAID, $payment->payment_status);
        $this->assertNotNull($payment->paid_at);
    }

    public function test_sync_billing_uses_for_update_locks_on_medical_record_and_payment_record(): void
    {
        $service = app(MedicalRecordBillingService::class);
        $record = $this->createMedicalRecord(['total_price' => '0.00']);

        DB::flushQueryLog();
        DB::enableQueryLog();
        $service->syncBilling($record->med_record_id);
        $queries = array_map(static fn (array $entry): string => strtolower($entry['query']), DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertNotEmpty(array_filter(
            $queries,
            static fn (string $sql): bool => str_contains($sql, 'from `medical_record`') && str_contains($sql, 'for update'),
        ));
        $this->assertNotEmpty(array_filter(
            $queries,
            static fn (string $sql): bool => str_contains($sql, 'from `payment_record`') && str_contains($sql, 'for update'),
        ));
    }

    private function createMedicalRecord(array $overrides = []): MedicalRecord
    {
        $this->sequence++;
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule->doctor_schedule_id,
            'appointment_code' => 'APT-MR-'.$this->sequence,
        ]);

        return MedicalRecord::create($overrides + [
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id,
            'initial_diagnosis' => 'Initial diagnosis',
        ]);
    }

    private function createLabTestRequest(
        MedicalRecord $record,
        ?string $totalPrice,
        LabTestRequestStatus $status,
    ): LabTestRequest {
        $this->sequence++;

        return LabTestRequest::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'LTR-'.$this->sequence,
            'status' => $status,
            'payment_status' => PaymentStatus::UNPAID,
            'total_price' => $totalPrice,
        ]);
    }

    private function createMedicalServiceRequest(
        MedicalRecord $record,
        ?string $totalPrice,
        MedicalServiceRequestStatus $status,
    ): MedicalServiceRequest {
        $this->sequence++;

        return MedicalServiceRequest::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MSR-'.$this->sequence,
            'status' => $status,
            'payment_status' => PaymentStatus::UNPAID,
            'total_price' => $totalPrice,
        ]);
    }
}
