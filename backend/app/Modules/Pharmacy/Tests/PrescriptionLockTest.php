<?php

namespace App\Modules\Pharmacy\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\MedicalRecordStatus;
use App\Enums\PaymentStatus;
use App\Models\Account;
use App\Models\Appointment;
use App\Models\Branch;
use App\Models\ConsultationFee;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\MedicalRecord;
use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\Prescription;
use App\Models\PrescriptionDetail;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\Specialty;
use App\Modules\Pharmacy\Services\PrescriptionService;
use Illuminate\Database\MySqlConnection;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PDO;
use PDOException;
use RuntimeException;
use Tests\TestCase;

class PrescriptionLockTest extends TestCase
{
    private static ?PDO $fixturePdo = null;

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('PrescriptionLockTest requires the dedicated healthcare_test MySQL database');
        }
        parent::setUp();
        if (! Schema::hasTable('prescription')) {
            $this->artisan('migrate');
        }
        self::$fixturePdo = DB::connection()->getPdo();
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$fixturePdo !== null) {
            $connection = new MySqlConnection(self::$fixturePdo, 'healthcare_test');
            $connection->getSchemaBuilder()->dropAllTables();
            $connection->disconnect();
            self::$fixturePdo = null;
            RefreshDatabaseState::$migrated = false;
        }
        parent::tearDownAfterClass();
    }

    private function secondConnection(): PDO
    {
        $cfg = config('database.connections.mysql');
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $cfg['host'], $cfg['port'], $cfg['database']);
        $pdo = new PDO($dsn, $cfg['username'], $cfg['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);
        $pdo->exec('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');

        return $pdo;
    }

    private function tryLockRowNoWait(PDO $pdo, string $table, string $pkColumn, int $id): ?int
    {
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("SELECT {$pkColumn} FROM {$table} WHERE {$pkColumn} = ? FOR UPDATE NOWAIT");
            $stmt->execute([$id]);
            $stmt->fetchAll();

            return null;
        } catch (PDOException $exception) {
            return (int) ($exception->errorInfo[1] ?? 0);
        } finally {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
        }
    }

    /**
     * @return array{MedicalRecord, Medicine, MedicineLot, MedicineLot}
     */
    private function seedLockFixtures(string $suffix): array
    {
        $specialty = Specialty::create(['specialty_code' => 'PRL-'.$suffix, 'specialty_name' => 'Spec '.$suffix]);
        $role = Role::firstOrCreate(['role_name' => 'DOCTOR']);
        $account = Account::create(['email' => 'doc-'.$suffix.'@lock.test', 'role_id' => $role->role_id]);
        $doctor = Doctor::create([
            'account_id' => $account->account_id,
            'full_name' => 'Doc '.$suffix,
            'specialty_id' => $specialty->specialty_id,
            'license_num' => 'LIC-'.$suffix,
        ]);
        $branch = Branch::create(['branch_name' => 'Br '.$suffix, 'branch_address' => 'Addr '.$suffix]);
        $roomType = RoomType::create(['room_type_name' => 'RT '.$suffix]);
        $room = Room::create([
            'room_code' => 'RM-'.$suffix,
            'room_type_id' => $roomType->room_type_id,
            'branch_id' => $branch->branch_id,
        ]);
        $patient = Patient::create(['full_name' => 'Pat '.$suffix]);
        $fee = ConsultationFee::create([
            'fee_code' => 'FEE-'.$suffix,
            'fee_name' => 'Consult',
            'specialty' => $specialty->specialty_name,
            'specialty_id' => $specialty->specialty_id,
            'price' => '100000.00',
        ]);
        $schedule = DoctorSchedule::create([
            'doctor_id' => $doctor->doctor_id,
            'room_id' => $room->room_id,
            'schedule_date' => '2026-12-20',
            'shift' => 'MORNING',
            'max_capacity' => 5,
        ]);
        $appointment = Appointment::create([
            'patient_id' => $patient->patient_id,
            'doctor_schedule_id' => $schedule->doctor_schedule_id,
            'fee_id' => $fee->fee_id,
            'queue_num' => 1,
            'appointment_code' => 'APT-'.$suffix,
            'status' => AppointmentStatus::COMPLETED,
            'initial_symptoms' => 'Test',
            'visit_reason' => 'Test',
            'fee_name_snapshot' => $fee->fee_name,
            'fee_price_snapshot' => $fee->price,
        ]);
        $medicalRecord = MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $doctor->doctor_id,
            'patient_id' => $patient->patient_id,
            'initial_diagnosis' => 'Lock test',
            'status' => MedicalRecordStatus::COMPLETED,
        ]);
        $medicine = Medicine::create([
            'medicine_name' => 'Lock Med '.$suffix,
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '2000.00',
        ]);
        $activeLot = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'ACT-'.$suffix,
            'expiry_date' => '2027-06-01',
            'quantity' => 20,
            'is_active' => 1,
        ]);
        $inactiveLot = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'INACT-'.$suffix,
            'expiry_date' => '2027-06-01',
            'quantity' => 50,
            'is_active' => 0,
        ]);

        return [$medicalRecord, $medicine, $activeLot, $inactiveLot];
    }

    public function test_create_and_dispense_acquire_innodb_for_update_locks_and_block_on_contention(): void
    {
        $suffix = substr(uniqid(), -6);
        [$medicalRecord, $medicine, $activeLot, $inactiveLot] = $this->seedLockFixtures($suffix);
        $other = $this->secondConnection();

        try {
            // 1. Inside an open transaction calling createPrescription, medical_record and active medicine_lot are locked FOR UPDATE; inactive lot is not.
            DB::beginTransaction();
            try {
                app(PrescriptionService::class)->createPrescription([
                    'medicalRecordId' => $medicalRecord->med_record_id,
                    'note' => 'Lock test',
                    'details' => [[
                        'medicineId' => $medicine->medicine_id,
                        'dosage' => '500mg',
                        'frequency' => '2x',
                        'duration' => '3d',
                        'quantity' => 5,
                        'instruction' => null,
                    ]],
                ]);

                // MySQL 8 ER_LOCK_NOWAIT = 3572 on locked rows.
                $this->assertSame(3572, $this->tryLockRowNoWait($other, 'medical_record', 'med_record_id', $medicalRecord->med_record_id));
                $this->assertSame(3572, $this->tryLockRowNoWait($other, 'medicine_lot', 'medicine_lot_id', $activeLot->medicine_lot_id));
                $this->assertNull($this->tryLockRowNoWait($other, 'medicine_lot', 'medicine_lot_id', $inactiveLot->medicine_lot_id));
            } finally {
                DB::rollBack();
            }

            // Locks released after rollback and no prescription persisted.
            $this->assertNull($this->tryLockRowNoWait($other, 'medical_record', 'med_record_id', $medicalRecord->med_record_id));
            $this->assertNull($this->tryLockRowNoWait($other, 'medicine_lot', 'medicine_lot_id', $activeLot->medicine_lot_id));
            $this->assertNull(Prescription::where('med_record_id', $medicalRecord->med_record_id)->first());

            // 2. When another transaction holds FOR UPDATE on medical_record, createPrescription blocks until ER_LOCK_WAIT_TIMEOUT (1205).
            DB::statement('SET SESSION innodb_lock_wait_timeout = 1');
            $other->beginTransaction();
            try {
                $stmt = $other->prepare('SELECT med_record_id FROM medical_record WHERE med_record_id = ? FOR UPDATE');
                $stmt->execute([$medicalRecord->med_record_id]);
                $stmt->fetchColumn();

                $timedOut = false;
                try {
                    app(PrescriptionService::class)->createPrescription([
                        'medicalRecordId' => $medicalRecord->med_record_id,
                        'note' => 'Contention test',
                        'details' => [[
                            'medicineId' => $medicine->medicine_id,
                            'dosage' => '500mg',
                            'frequency' => '2x',
                            'duration' => '3d',
                            'quantity' => 5,
                            'instruction' => null,
                        ]],
                    ]);
                } catch (QueryException $exception) {
                    $this->assertSame(1205, (int) ($exception->errorInfo[1] ?? 0));
                    $timedOut = true;
                }
                $this->assertTrue($timedOut, 'Expected createPrescription to block on medical_record FOR UPDATE lock');
                $other->rollBack();
            } catch (\Throwable $e) {
                if ($other->inTransaction()) {
                    $other->rollBack();
                }
                throw $e;
            }

            // 3. Create & mark PAID, then verify dispensePrescription locks active lot FOR UPDATE and blocks under contention.
            $created = app(PrescriptionService::class)->createPrescription([
                'medicalRecordId' => $medicalRecord->med_record_id,
                'note' => 'Dispense lock test',
                'details' => [[
                    'medicineId' => $medicine->medicine_id,
                    'dosage' => '500mg',
                    'frequency' => '2x',
                    'duration' => '3d',
                    'quantity' => 5,
                    'instruction' => null,
                ]],
            ]);
            $prescriptionId = $created['prescriptionId'];
            PaymentRecord::where('prescription_id', $prescriptionId)->update([
                'payment_status' => PaymentStatus::PAID->value,
                'received_amount' => '10000.00',
            ]);

            DB::beginTransaction();
            try {
                app(PrescriptionService::class)->dispensePrescription($prescriptionId);
                $this->assertSame(3572, $this->tryLockRowNoWait($other, 'medicine_lot', 'medicine_lot_id', $activeLot->medicine_lot_id));
                $this->assertNull($this->tryLockRowNoWait($other, 'medicine_lot', 'medicine_lot_id', $inactiveLot->medicine_lot_id));
            } finally {
                DB::rollBack();
            }
            $this->assertSame(20, $activeLot->fresh()->quantity);
            $this->assertSame(1, Prescription::find($prescriptionId)->is_active);

            $other->beginTransaction();
            try {
                $stmt = $other->prepare('SELECT quantity FROM medicine_lot WHERE medicine_lot_id = ? FOR UPDATE');
                $stmt->execute([$activeLot->medicine_lot_id]);
                $stmt->fetchColumn();

                $timedOut = false;
                try {
                    app(PrescriptionService::class)->dispensePrescription($prescriptionId);
                } catch (QueryException $exception) {
                    $this->assertSame(1205, (int) ($exception->errorInfo[1] ?? 0));
                    $timedOut = true;
                }
                $this->assertTrue($timedOut, 'Expected dispensePrescription to block on medicine_lot FOR UPDATE lock');
                $other->rollBack();
            } catch (\Throwable $e) {
                if ($other->inTransaction()) {
                    $other->rollBack();
                }
                throw $e;
            }
        } finally {
            DB::statement('SET SESSION innodb_lock_wait_timeout = 50');
            if ($other->inTransaction()) {
                $other->rollBack();
            }
            PaymentRecord::whereIn('prescription_id', Prescription::where('med_record_id', $medicalRecord->med_record_id)->pluck('prescription_id'))->delete();
            PrescriptionDetail::whereIn('prescription_id', Prescription::where('med_record_id', $medicalRecord->med_record_id)->pluck('prescription_id'))->delete();
            Prescription::where('med_record_id', $medicalRecord->med_record_id)->delete();
            MedicineLot::where('medicine_id', $medicine->medicine_id)->delete();
            Medicine::whereKey($medicine->medicine_id)->delete();
            $appointmentId = $medicalRecord->appointment_id;
            $medicalRecord->delete();
            $appointment = Appointment::find($appointmentId);
            if ($appointment !== null) {
                $scheduleId = $appointment->doctor_schedule_id;
                $patientId = $appointment->patient_id;
                $feeId = $appointment->fee_id;
                $appointment->delete();
                $schedule = DoctorSchedule::find($scheduleId);
                $doctorId = $schedule?->doctor_id;
                $roomId = $schedule?->room_id;
                $schedule?->delete();
                Patient::whereKey($patientId)->delete();
                ConsultationFee::whereKey($feeId)->delete();
                $room = Room::find($roomId);
                $branchId = $room?->branch_id;
                $roomTypeId = $room?->room_type_id;
                $room?->delete();
                Branch::whereKey($branchId)->delete();
                RoomType::whereKey($roomTypeId)->delete();
                $doctor = Doctor::find($doctorId);
                $accountId = $doctor?->account_id;
                $specialtyId = $doctor?->specialty_id;
                $doctor?->delete();
                Account::whereKey($accountId)->delete();
                Specialty::whereKey($specialtyId)->delete();
            }
        }
    }
}
