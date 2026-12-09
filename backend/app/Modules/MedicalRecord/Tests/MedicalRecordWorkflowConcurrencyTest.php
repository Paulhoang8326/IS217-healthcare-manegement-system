<?php

namespace App\Modules\MedicalRecord\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\LabTestRequestStatus;
use App\Enums\MedicalRecordStatus;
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

class MedicalRecordWorkflowConcurrencyTest extends TestCase
{
    use DatabaseMigrations;

    private Doctor $doctor;

    private Patient $patient;

    private DoctorSchedule $schedule;

    private int $sequence = 0;

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('MedicalRecord workflow concurrency tests require the dedicated healthcare_test MySQL database');
        }

        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00'));

        $role = Role::firstOrCreate(['role_name' => 'DOCTOR']);
        $account = Account::create(['email' => 'mr-wf-conc-doctor@test.local', 'role_id' => $role->role_id]);
        $this->doctor = Doctor::create([
            'account_id' => $account->account_id,
            'full_name' => 'Doctor Workflow Conc',
            'license_num' => 'LIC-MR-WF-CONC',
        ]);
        $this->patient = Patient::create(['full_name' => 'Patient Workflow Conc', 'identity_num' => 'ID-MR-WF-CONC']);
        $room = Room::create([
            'room_code' => 'ROOM-WF-CONC',
            'room_type_id' => RoomType::create(['room_type_name' => 'Clinic WF Conc'])->room_type_id,
            'branch_id' => Branch::create(['branch_name' => 'Branch WF Conc', 'branch_address' => 'Address'])->branch_id,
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

    public function test_validate_can_create_request_holds_medical_record_lock_inside_caller_transaction(): void
    {
        $record = $this->seedMedicalRecord(MedicalRecordStatus::DRAFT);
        $observer = new WorkflowLockObserver(DB::connection());

        $input = new InputStream;
        $first = $this->worker(['mode' => 'hold_validate_create', 'medicalRecordId' => $record->med_record_id]);
        $first->setInput($input);
        $second = $this->worker(['mode' => 'run_validate_create', 'medicalRecordId' => $record->med_record_id]);

        try {
            $first->start();
            $holderConnId = $this->waitForHandshake($first, 'READY');
            $observer->assertRowLockedNowait('medical_record', 'med_record_id', $record->med_record_id);

            $second->start();
            $blockedConnId = $this->waitForHandshake($second, 'START');
            $this->assertNotSame($holderConnId, $blockedConnId);

            $barrier = $observer->waitForLockBarrier(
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
            $this->assertTrue($this->workerResult($second)['success']);
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    public function test_validate_can_update_request_locks_medical_record_without_locking_payment_record(): void
    {
        $record = $this->seedMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        PaymentRecord::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '100000.00',
            'received_amount' => '100000.00',
            'payment_status' => PaymentStatus::PAID,
        ]);
        $observer = new WorkflowLockObserver(DB::connection());

        $input = new InputStream;
        $first = $this->worker(['mode' => 'hold_validate_update', 'medicalRecordId' => $record->med_record_id]);
        $first->setInput($input);
        $second = $this->worker(['mode' => 'run_validate_update', 'medicalRecordId' => $record->med_record_id]);

        try {
            $first->start();
            $holderConnId = $this->waitForHandshake($first, 'READY');
            $observer->assertRowLockedNowait('medical_record', 'med_record_id', $record->med_record_id);
            $this->assertFalse($observer->isRowLockedNowait('payment_record', 'med_record_id', $record->med_record_id));

            $second->start();
            $blockedConnId = $this->waitForHandshake($second, 'START');
            $this->assertNotSame($holderConnId, $blockedConnId);

            $barrier = $observer->waitForLockBarrier(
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
            $this->assertTrue($this->workerResult($second)['success']);
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    public function test_concurrent_complete_if_ready_serializes_without_double_completion_or_version_conflict(): void
    {
        $record = $this->seedMedicalRecord(MedicalRecordStatus::IN_PROGRESS);
        $this->sequence++;
        $lab = LabTestRequest::create([
            'med_record_id' => $record->med_record_id,
            'request_code' => 'LTR-WF-CONC-'.$this->sequence,
            'status' => LabTestRequestStatus::SAMPLE_COLLECTED,
            'payment_status' => PaymentStatus::PAID,
        ]);
        $observer = new WorkflowLockObserver(DB::connection());

        $input = new InputStream;
        $first = $this->worker([
            'mode' => 'hold_complete_if_ready',
            'medicalRecordId' => $record->med_record_id,
            'labTestRequestId' => $lab->lab_test_request_id,
        ]);
        $first->setInput($input);
        $second = $this->worker(['mode' => 'run_complete_if_ready', 'medicalRecordId' => $record->med_record_id]);

        try {
            $first->start();
            $holderConnId = $this->waitForHandshake($first, 'READY');
            $observer->assertRowLockedNowait('medical_record', 'med_record_id', $record->med_record_id);

            $second->start();
            $blockedConnId = $this->waitForHandshake($second, 'START');
            $this->assertNotSame($holderConnId, $blockedConnId);

            $barrier = $observer->waitForLockBarrier(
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
            $this->assertTrue($this->workerResult($second)['success']);

            $record->refresh();
            $appointment = $record->appointment()->firstOrFail();
            $this->assertSame(MedicalRecordStatus::COMPLETED, $record->status);
            $this->assertSame(1, $record->version_number);
            $this->assertSame('2026-11-17 09:00:00', $record->getAttribute('completed_at')->format('Y-m-d H:i:s'));
            $this->assertSame(AppointmentStatus::COMPLETED, $appointment->status);
            $this->assertSame(1, $appointment->version_number);
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    private function seedMedicalRecord(MedicalRecordStatus $status): MedicalRecord
    {
        $this->sequence++;
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule->doctor_schedule_id,
            'appointment_code' => 'APT-WF-CONC-'.$this->sequence,
            'status' => AppointmentStatus::IN_PROGRESS,
        ]);

        return MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id,
            'initial_diagnosis' => 'Workflow concurrency',
            'status' => $status,
        ]);
    }

    /**
     * @param  array{mode: string, medicalRecordId: int, labTestRequestId?: int}  $payload
     */
    private function worker(array $payload): Process
    {
        return new Process(
            [PHP_BINARY, __DIR__.'/workflow-worker.php', base64_encode(json_encode($payload, JSON_THROW_ON_ERROR))],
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
