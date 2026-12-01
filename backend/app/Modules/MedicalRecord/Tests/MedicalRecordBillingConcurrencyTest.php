<?php

namespace App\Modules\MedicalRecord\Tests;

use App\Enums\LabTestRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\Account;
use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use Closure;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class MedicalRecordBillingConcurrencyTest extends TestCase
{
    use DatabaseMigrations;

    private Doctor $doctor;

    private Patient $patient;

    private DoctorSchedule $schedule;

    private int $sequence = 0;

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('MedicalRecord billing concurrency tests require the dedicated healthcare_test MySQL database');
        }

        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00'));

        $role = Role::firstOrCreate(['role_name' => 'DOCTOR']);
        $account = Account::create(['email' => 'mr-concurrency-doctor@test.local', 'role_id' => $role->role_id]);
        $this->doctor = Doctor::create([
            'account_id' => $account->account_id,
            'full_name' => 'Doctor Concurrency',
            'license_num' => 'LIC-MR-CONC',
        ]);
        $this->patient = Patient::create(['full_name' => 'Patient Concurrency', 'identity_num' => 'ID-MR-CONC']);
        $room = Room::create([
            'room_code' => 'ROOM-MR-CONC',
            'room_type_id' => RoomType::create(['room_type_name' => 'Clinic Concurrency'])->room_type_id,
            'branch_id' => Branch::create(['branch_name' => 'Branch Concurrency', 'branch_address' => 'Address'])->branch_id,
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

    public function test_concurrent_sync_billing_serializes_across_processes_without_lost_update(): void
    {
        [$record, $payment] = $this->seedMedicalRecordWithBilling('100000.00', '50000.00', PaymentStatus::PARTIAL);
        $verifier = new MysqlLockBarrierVerifier(DB::connection());

        $input = new InputStream;
        $first = $this->worker([
            'mode' => 'hold_lab_and_sync',
            'medicalRecordId' => $record->med_record_id,
            'amount' => '50000.00',
            'requestCode' => 'LTR-CONC-1',
        ]);
        $first->setInput($input);

        $second = $this->worker([
            'mode' => 'add_service_and_sync',
            'medicalRecordId' => $record->med_record_id,
            'amount' => '25000.00',
            'requestCode' => 'MSR-CONC-1',
        ]);

        try {
            $first->start();
            $holderConnId = $this->waitForHandshake($first, 'READY');
            $verifier->assertRowLockedNowait('medical_record', 'med_record_id', $record->med_record_id);

            $second->start();
            $blockedConnId = $this->waitForHandshake($second, 'START');
            $this->assertNotSame($holderConnId, $blockedConnId);

            // Second transaction inserts a child row referencing medical_record, blocking behind holder's X-lock in MySQL.
            $barrier = $verifier->waitForLockBarrier(
                $blockedConnId,
                $holderConnId,
                'medical_record',
                'med_record_id',
                $record->med_record_id,
                ['insert into `medical_service_request`'],
                fn (): bool => $second->isRunning(),
                $this->workerDiagnostics($first, $second),
            );
            $this->assertContains($barrier['strategy'], ['performance_schema.data_lock_waits', 'nowait+show_full_processlist_fallback']);

            $input->write("commit\n");
            $input->close();
            $first->wait();
            $second->wait();

            $this->assertTrue($this->workerResult($first)['success']);
            $this->assertTrue($this->workerResult($second)['success']);

            $record->refresh();
            $payment->refresh();
            $this->assertSame('175000.00', $record->total_price);
            $this->assertSame(2, $record->version_number);
            $this->assertSame('175000.00', $payment->total_price);
            $this->assertSame('50000.00', $payment->received_amount);
            $this->assertSame(PaymentStatus::PARTIAL, $payment->payment_status);
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    /**
     * Simulates PaymentRecordServiceImpl#recordMedicalRecordCashPayment waiting behind an active syncBilling transaction.
     */
    public function test_concurrent_payment_waits_for_in_flight_sync_and_settles_latest_total(): void
    {
        [$record, $payment] = $this->seedMedicalRecordWithBilling('100000.00', '0.00', PaymentStatus::UNPAID);
        $verifier = new MysqlLockBarrierVerifier(DB::connection());

        $input = new InputStream;
        $first = $this->worker([
            'mode' => 'hold_lab_and_sync',
            'medicalRecordId' => $record->med_record_id,
            'amount' => '50000.00',
            'requestCode' => 'LTR-CONC-2',
        ]);
        $first->setInput($input);

        $second = $this->worker([
            'mode' => 'sync_and_pay_full',
            'medicalRecordId' => $record->med_record_id,
            'amount' => '0.00',
            'requestCode' => '',
        ]);

        try {
            $first->start();
            $holderConnId = $this->waitForHandshake($first, 'READY');
            $verifier->assertRowLockedNowait('medical_record', 'med_record_id', $record->med_record_id);

            $second->start();
            $blockedConnId = $this->waitForHandshake($second, 'START');
            $this->assertNotSame($holderConnId, $blockedConnId);

            $barrier = $verifier->waitForLockBarrier(
                $blockedConnId,
                $holderConnId,
                'medical_record',
                'med_record_id',
                $record->med_record_id,
                ['`medical_record`', 'for update'],
                fn (): bool => $second->isRunning(),
                $this->workerDiagnostics($first, $second),
            );
            $this->assertContains($barrier['strategy'], ['performance_schema.data_lock_waits', 'nowait+show_full_processlist_fallback']);

            $input->write("commit\n");
            $input->close();
            $first->wait();
            $second->wait();

            $this->assertTrue($this->workerResult($first)['success']);
            $secondResult = $this->workerResult($second);
            $this->assertTrue($secondResult['success']);
            $this->assertSame('150000.00', $secondResult['paidAmount']);

            $record->refresh();
            $payment->refresh();
            $this->assertSame('150000.00', $record->total_price);
            $this->assertSame(1, $record->version_number);
            $this->assertSame('150000.00', $payment->total_price);
            $this->assertSame('150000.00', $payment->received_amount);
            $this->assertSame(PaymentStatus::PAID, $payment->payment_status);
            $this->assertNotNull($payment->paid_at);
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    /**
     * Simulates an active payment transaction holding locks while a concurrent syncBilling waits and preserves PAID state.
     */
    public function test_concurrent_sync_waits_for_in_flight_payment_and_preserves_paid_status(): void
    {
        [$record, $payment] = $this->seedMedicalRecordWithBilling('100000.00', '0.00', PaymentStatus::UNPAID);
        $verifier = new MysqlLockBarrierVerifier(DB::connection());

        $input = new InputStream;
        $first = $this->worker([
            'mode' => 'hold_payment_after_sync',
            'medicalRecordId' => $record->med_record_id,
            'amount' => '0.00',
            'requestCode' => '',
        ]);
        $first->setInput($input);

        $second = $this->worker([
            'mode' => 'sync_only',
            'medicalRecordId' => $record->med_record_id,
            'amount' => '0.00',
            'requestCode' => '',
        ]);

        try {
            $first->start();
            $holderConnId = $this->waitForHandshake($first, 'READY');
            $verifier->assertRowLockedNowait('medical_record', 'med_record_id', $record->med_record_id);
            $verifier->assertRowLockedNowait('payment_record', 'med_record_id', $record->med_record_id);

            $second->start();
            $blockedConnId = $this->waitForHandshake($second, 'START');
            $this->assertNotSame($holderConnId, $blockedConnId);

            $barrier = $verifier->waitForLockBarrier(
                $blockedConnId,
                $holderConnId,
                'medical_record',
                'med_record_id',
                $record->med_record_id,
                ['`medical_record`', 'for update'],
                fn (): bool => $second->isRunning(),
                $this->workerDiagnostics($first, $second),
            );
            $this->assertContains($barrier['strategy'], ['performance_schema.data_lock_waits', 'nowait+show_full_processlist_fallback']);

            $input->write("commit\n");
            $input->close();
            $first->wait();
            $second->wait();

            $firstResult = $this->workerResult($first);
            $this->assertTrue($firstResult['success']);
            $this->assertSame('100000.00', $firstResult['paidAmount']);
            $this->assertTrue($this->workerResult($second)['success']);

            $record->refresh();
            $payment->refresh();
            $this->assertSame('100000.00', $record->total_price);
            $this->assertSame(0, $record->version_number);
            $this->assertSame('100000.00', $payment->total_price);
            $this->assertSame('100000.00', $payment->received_amount);
            $this->assertSame(PaymentStatus::PAID, $payment->payment_status);
            $this->assertNotNull($payment->paid_at);
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    /**
     * @return array{MedicalRecord, PaymentRecord}
     */
    private function seedMedicalRecordWithBilling(
        string $initialTotal,
        string $receivedAmount,
        PaymentStatus $paymentStatus,
    ): array {
        $this->sequence++;
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule->doctor_schedule_id,
            'appointment_code' => 'APT-CONC-'.$this->sequence,
        ]);

        $record = MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id,
            'initial_diagnosis' => 'Concurrency test',
            'total_price' => $initialTotal,
        ]);

        LabTestRequest::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'LTR-INIT-'.$this->sequence,
            'status' => LabTestRequestStatus::NOT_COLLECTED,
            'payment_status' => PaymentStatus::UNPAID,
            'total_price' => $initialTotal,
        ]);

        $payment = PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => $initialTotal,
            'received_amount' => $receivedAmount,
            'payment_status' => $paymentStatus,
        ]);

        return [$record, $payment];
    }

    /**
     * @param  array{mode: string, medicalRecordId: int, amount: string, requestCode: string}  $payload
     */
    private function worker(array $payload): Process
    {
        return new Process(
            [PHP_BINARY, __DIR__.'/billing-worker.php', base64_encode(json_encode($payload, JSON_THROW_ON_ERROR))],
            base_path(),
            timeout: 25,
        );
    }

    private function waitForHandshake(Process $process, string $prefix, int $timeoutSeconds = 15): int
    {
        $deadline = microtime(true) + $timeoutSeconds;
        $pattern = '/^'.preg_quote($prefix, '/').' (\d+)$/m';

        while (microtime(true) < $deadline) {
            $output = $process->getOutput();
            if (preg_match($pattern, $output, $match) === 1) {
                return (int) $match[1];
            }
            if (! $process->isRunning()) {
                $this->fail('Worker exited before '.$prefix.' handshake (exit '.$process->getExitCode().'): '.$output.$process->getErrorOutput());
            }
            usleep(25000);
        }

        $this->fail('Timed out waiting for '.$prefix.' handshake: '.$process->getOutput().$process->getErrorOutput());
    }

    /**
     * @return Closure(): string
     */
    private function workerDiagnostics(Process $holder, Process $contender): Closure
    {
        return static fn (): string => sprintf(
            'holder(running=%s,exit=%s,out=%s,err=%s) contender(running=%s,exit=%s,out=%s,err=%s)',
            $holder->isRunning() ? 'true' : 'false',
            (string) ($holder->getExitCode() ?? 'null'),
            trim($holder->getOutput()),
            trim($holder->getErrorOutput()),
            $contender->isRunning() ? 'true' : 'false',
            (string) ($contender->getExitCode() ?? 'null'),
            trim($contender->getOutput()),
            trim($contender->getErrorOutput()),
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function workerResult(Process $process): array
    {
        $this->assertSame(0, $process->getExitCode(), $process->getOutput().$process->getErrorOutput());
        $this->assertSame(1, preg_match('/^RESULT (.+)$/m', $process->getOutput(), $match), $process->getOutput().$process->getErrorOutput());

        return json_decode($match[1], true, 512, JSON_THROW_ON_ERROR);
    }
}
