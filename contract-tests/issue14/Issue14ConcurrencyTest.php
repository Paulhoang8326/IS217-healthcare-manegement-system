<?php

use App\Models\Appointment;
use App\Models\DoctorSchedule;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\PaymentTransaction;
use App\Modules\Appointment\Services\AppointmentService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;
use Tests\Shared\PersonOneModuleTestCase;

final class Issue14ConcurrencyTest extends PersonOneModuleTestCase
{
    private static bool $schemaPrepared = false;

    private array $barriers = [];

    public function createApplication(): Application
    {
        $app = parent::createApplication();
        if (DB::connection()->getDriverName() !== 'mysql' || DB::connection()->getDatabaseName() !== 'healthcare_test') {
            throw new RuntimeException('Pass DB_DATABASE=healthcare_test to the PHP process before booting the application');
        }
        if (DB::selectOne('SELECT DATABASE() AS db')->db !== 'healthcare_test') {
            throw new RuntimeException('Refusing migration outside the dedicated test database');
        }
        if (! self::$schemaPrepared) {
            // Other regression suites drop their fixture schema on teardown.
            // Recreate this suite's owned DB once, never once per race.
            if ($app->make(Kernel::class)->call('migrate:fresh', ['--force' => true]) !== 0) {
                throw new RuntimeException('Could not prepare the concurrency test schema');
            }
            self::$schemaPrepared = true;
        }

        return $app;
    }

    public static function matrix(): iterable
    {
        foreach (range(1, 3) as $iteration) {
            foreach (['last-slot', 'same-patient', 'duplicate-webhook', 'transaction-conflict',
                'payment-expiry', 'expiry-payment', 'payment-cancel', 'cancel-payment',
                'update-booking', 'booking-update-stale', 'rollback-booking'] as $scenario) {
                yield $scenario.' #'.$iteration => [$scenario, $iteration];
            }
        }
    }

    protected function tearDown(): void
    {
        try {
            // This suite owns the dedicated test database. It never resets the
            // separate healthcare_contract18 schema used by the HTTP baselines.
            if (DB::connection()->getDriverName() !== 'mysql' || DB::connection()->getDatabaseName() !== 'healthcare_test') {
                throw new RuntimeException('Refusing cleanup outside healthcare_test');
            }
            DB::statement('SET FOREIGN_KEY_CHECKS=0');
            try {
                foreach (DB::select('SHOW TABLES') as $row) {
                    $table = array_values((array) $row)[0];
                    if ($table !== 'migrations') {
                        DB::table($table)->delete();
                    }
                }
            } finally {
                DB::statement('SET FOREIGN_KEY_CHECKS=1');
            }
        } finally {
            parent::tearDown();
        }
    }

    #[DataProvider('matrix')]
    public function test_committed_state_after_independent_process_races(string $scenario, int $iteration): void
    {
        $identity = DB::selectOne('SELECT VERSION() AS version, @@transaction_isolation AS isolation_level, CONNECTION_ID() AS id');
        $this->assertStringStartsWith('8.', $identity->version);
        $this->assertSame('READ-COMMITTED', $identity->isolation_level);
        $schedule = $this->schedule(['max_capacity' => 1]);
        $booking = $this->http('POST', '/api/appointments', $this->booking($schedule));
        if (in_array($scenario, ['last-slot', 'same-patient', 'rollback-booking'], true)) {
            $otherSchedule = $scenario === 'same-patient' ? $this->schedule(['shift' => 'AFTERNOON']) : $schedule;
            $otherPatient = $scenario === 'same-patient' ? $this->patient : Patient::create(['full_name' => 'Issue14 second patient']);
            $second = $this->http('POST', '/api/appointments', $this->booking($otherSchedule, ['patientId' => $otherPatient->getKey()]));
            [$a, $b] = $this->race($booking + ['rollback' => $scenario === 'rollback-booking'], $second);
            $this->assertSame($scenario === 'rollback-booking' ? 200 : 201, $a['status']);
            $this->assertSame($scenario === 'rollback-booking' ? 201 : 400, $b['status']);
            if ($scenario !== 'rollback-booking') {
                $this->assertSame($scenario === 'last-slot' ? 'Doctor schedule is full' : 'Patient already has an active appointment', $b['body']);
            }
            $stored = Appointment::firstOrFail();
            $this->assertSame($scenario === 'rollback-booking' ? $otherPatient->getKey() : $this->patient->getKey(), $stored->patient_id);
            $this->assertSame(1, $stored->queue_num);
            $this->assertSame('PENDING', $stored->getAttribute('status')->value);
            $this->assertSame(0, $stored->version_number);
            $this->assertSame(1, Appointment::count());
            $this->assertSame(1, PaymentRecord::count());
            $this->assertSame('UNPAID', $stored->paymentRecord->getAttribute('payment_status')->value);
            $this->assertSame('0.00', $stored->paymentRecord->getAttribute('received_amount'));
            $this->assertSame('150000.00', $stored->getAttribute('fee_price_snapshot'));
            $this->assertSame(0, PaymentTransaction::count());
            $this->scheduleState($schedule, 1, 1, 1);
            if ($scenario === 'same-patient') {
                $this->scheduleState($otherSchedule, 0, 0, 0);
            }
        } elseif (in_array($scenario, ['update-booking', 'booking-update-stale'], true)) {
            $update = $this->http('PUT', '/api/doctor-schedules/'.$schedule->getKey(), [
                'doctorId' => $this->doctor->getKey(), 'roomId' => $this->room->getKey(),
                'scheduleDate' => '2026-11-18', 'shift' => 'MORNING', 'maxCapacity' => 2, 'note' => 'Issue14 update',
            ]);
            if ($scenario === 'update-booking') {
                [$a, $b] = $this->race($update, $booking);
                $this->assertSame(200, $a['status']);
                $this->assertSame(201, $b['status']);
                $this->assertSame(2, $schedule->fresh()->max_capacity);
                $this->assertSame('Issue14 update', $schedule->fresh()->note);
                $this->scheduleState($schedule, 1, 1, 2);
            } else {
                // A real PUT loads version 0, then waits while the independent
                // booking commits version 1. No invented request version field.
                [$a, $b] = $this->race($booking + ['pauseAfterLock' => true], array_replace($update, ['operation' => 'update-stale']));
                $this->assertSame(201, $a['status']);
                $this->assertSame(409, $b['status']);
                $this->assertSame('Data was changed by another transaction, please try again', $b['body']);
                $this->assertSame(1, $schedule->fresh()->max_capacity);
                $this->assertNull($schedule->fresh()->note);
                $this->scheduleState($schedule, 1, 1, 1);
            }
            $this->assertSame(1, Appointment::count());
            $this->assertSame(1, Appointment::firstOrFail()->queue_num);
            $this->assertSame(0, Appointment::firstOrFail()->version_number);
            $this->assertSame(1, PaymentRecord::count());
            $this->assertSame('UNPAID', PaymentRecord::firstOrFail()->getAttribute('payment_status')->value);
            $this->assertSame('0.00', PaymentRecord::firstOrFail()->getAttribute('received_amount'));
            $this->assertSame(0, PaymentTransaction::count());
        } else {
            $schedule->max_capacity = 5;
            $schedule->save();
            $appointment = app(AppointmentService::class)->create($this->booking($schedule));
            $id = $appointment['appointmentId'];
            $webhook = $this->http('POST', '/api/appointments/sepay/webhook', [
                'id' => 14001, 'transferType' => 'in', 'transferAmount' => 150000,
                'accountNumber' => '123456', 'content' => $appointment['appointmentCode'],
            ]);
            $expiry = ['operation' => 'expire', 'now' => '2026-11-17 09:10:00'];
            $cancel = $this->http('POST', '/api/appointments/'.$id.'/cancel');
            $paymentWins = ! in_array($scenario, ['expiry-payment', 'cancel-payment'], true);
            if ($scenario === 'duplicate-webhook') {
                [$a, $b] = $this->race($webhook, $webhook);
                $this->assertSame(200, $b['status']);
                $this->assertSame(json_decode($a['body'], true), json_decode($b['body'], true));
            } elseif ($scenario === 'transaction-conflict') {
                $otherPatient = Patient::create(['full_name' => 'Issue14 conflict patient']);
                $other = app(AppointmentService::class)->create($this->booking($schedule, ['patientId' => $otherPatient->getKey()]));
                $second = $webhook;
                $second['payload']['content'] = $other['appointmentCode'];
                [$a, $b] = $this->race($webhook, $second);
                $this->assertSame(400, $b['status']);
                $this->assertSame('Payment confirmation conflict detected', $b['body']);
                $loser = Appointment::findOrFail($other['appointmentId']);
                $this->assertSame('PENDING', $loser->getAttribute('status')->value);
                $this->assertSame(0, $loser->version_number);
                $this->assertNull($loser->sepay_transaction_id);
                $this->assertNull($loser->getAttribute('paid_at'));
                $this->assertSame('UNPAID', $loser->paymentRecord->getAttribute('payment_status')->value);
                $this->assertSame('0.00', $loser->paymentRecord->getAttribute('received_amount'));
                $this->assertNull($loser->paymentRecord->getAttribute('paid_at'));
            } elseif (str_contains($scenario, 'expiry')) {
                if ($paymentWins) {
                    [$a, $b] = $this->race($webhook, $expiry);
                    $this->assertSame(0, $b['exitCode']);
                } else {
                    $webhook['now'] = $expiry['now'];
                    [$a, $b] = $this->race($expiry, $webhook);
                    $this->assertSame(400, $b['status']);
                    $this->assertSame('Only pending appointments can be confirmed for payment', $b['body']);
                }
            } else {
                [$a, $b] = $paymentWins ? $this->race($webhook, $cancel) : $this->race($cancel, $webhook);
                $this->assertSame(400, $b['status']);
                $this->assertSame($paymentWins ? 'Paid appointments cannot be cancelled' : 'Only pending appointments can be confirmed for payment', $b['body']);
            }
            $this->assertSame(200, $a['status']);
            $stored = Appointment::findOrFail($id);
            $this->assertSame($paymentWins ? 'CONFIRMED' : ($scenario === 'expiry-payment' ? 'PAYMENT_EXPIRED' : 'CANCELLED'), $stored->getAttribute('status')->value);
            $this->assertSame(1, $stored->queue_num);
            $this->assertSame(1, $stored->version_number);
            $this->assertSame($paymentWins ? 14001 : null, $stored->sepay_transaction_id);
            $this->assertSame($paymentWins, $stored->getAttribute('paid_at') !== null);
            $this->assertSame(! $paymentWins, $stored->getAttribute('cancelled_at') !== null);
            $invoice = $stored->paymentRecord;
            $this->assertSame($paymentWins ? 'PAID' : 'UNPAID', $invoice->getAttribute('payment_status')->value);
            $this->assertSame($paymentWins ? '150000.00' : '0.00', $invoice->getAttribute('received_amount'));
            $this->assertSame($paymentWins, $invoice->getAttribute('paid_at') !== null);
            $this->assertSame($paymentWins ? 1 : 0, PaymentTransaction::count());
            if ($paymentWins) {
                $transaction = PaymentTransaction::firstOrFail();
                $this->assertSame($invoice->getKey(), $transaction->payment_record_id);
                $this->assertSame('SUCCESS', $transaction->getAttribute('process_status')->value);
                $this->assertSame('150000.00', $transaction->getAttribute('transfer_amount'));
            }
            $count = $scenario === 'transaction-conflict' ? 2 : 1;
            $this->assertSame($count, Appointment::count());
            $this->assertSame($count, PaymentRecord::count());
            $this->scheduleState($schedule, $paymentWins ? $count : 0, $count, $count + ($paymentWins ? 0 : 1));
        }
        fwrite(STDOUT, 'EVIDENCE '.json_encode(['scenario' => $scenario, 'iteration' => $iteration,
            'pass' => true, 'mysql' => $identity->version, 'isolation' => $identity->isolation_level,
            'observerConnectionId' => (int) $identity->id, 'barriers' => $this->barriers,
            'committedState' => [
                'schedules' => DB::table('doctor_schedule')->orderBy('doctor_schedule_id')->get(['doctor_schedule_id', 'max_capacity', 'current_booking_count', 'last_queue_number', 'version_number']),
                'appointments' => DB::table('appointment')->orderBy('appointment_id')->get(['appointment_id', 'patient_id', 'doctor_schedule_id', 'queue_num', 'status', 'version_number', 'sepay_transaction_id', 'paid_at', 'cancelled_at']),
                'invoices' => DB::table('payment_record')->orderBy('payment_record_id')->get(['payment_record_id', 'appointment_id', 'payment_status', 'total_price', 'received_amount', 'paid_at']),
                'transactions' => DB::table('payment_transaction')->orderBy('transaction_id')->get(['transaction_id', 'payment_record_id', 'sepay_transaction_id', 'process_status', 'transfer_amount']),
            ]], JSON_THROW_ON_ERROR)."\n");
    }

    private function http(string $method, string $path, array $payload = []): array
    {
        config(['jwt.access-token-expiration-ms' => 3600000]);

        return ['operation' => 'http', 'method' => $method, 'path' => $path,
            'payload' => $payload, 'authorization' => $this->auth()['Authorization']];
    }

    private function scheduleState(DoctorSchedule $schedule, int $count, int $queue, int $version): void
    {
        $stored = $schedule->fresh();
        $this->assertSame($count, $stored->current_booking_count);
        $this->assertSame($queue, $stored->last_queue_number);
        $this->assertSame($version, $stored->version_number);
        $this->assertLessThanOrEqual($stored->max_capacity, $stored->current_booking_count);
    }

    private function race(array $firstJob, array $secondJob): array
    {
        $input = new InputStream;
        $stale = ($secondJob['operation'] ?? '') === 'update-stale';
        $first = $this->worker($firstJob + (isset($firstJob['pauseAfterLock']) ? [] : ['hold' => true]));
        $first->setInput($input);
        $second = $this->worker($secondJob);
        try {
            $first->start();
            $this->assertTrue($first->waitUntil(fn ($type, $data) => str_contains($data, "READY\n")), $first->getOutput().$first->getErrorOutput());
            $second->start();
            $this->assertTrue($second->waitUntil(fn ($type, $data) => str_contains($data, $stale ? "LOADED\n" : 'CONNECTION ')), $second->getOutput().$second->getErrorOutput());
            preg_match('/CONNECTION (\d+)/', $first->getOutput(), $firstId);
            preg_match('/CONNECTION (\d+)/', $second->getOutput(), $secondId);
            $this->assertNotSame($firstId[1], $secondId[1]);
            $deadline = microtime(true) + 8;
            $blocked = false;
            do {
                $row = DB::selectOne('SELECT INFO FROM information_schema.PROCESSLIST WHERE ID = ?', [(int) $secondId[1]]);
                $sql = strtolower($row->INFO ?? '');
                if ((str_contains($sql, 'for update') || str_starts_with($sql, 'update ')) && $second->isRunning()) {
                    usleep(150000);
                    $again = DB::selectOne('SELECT INFO FROM information_schema.PROCESSLIST WHERE ID = ?', [(int) $secondId[1]]);
                    $blocked = ($again->INFO ?? null) === $row->INFO && $second->isRunning();
                }
                if (! $blocked) {
                    usleep(10000);
                }
            } while (! $blocked && microtime(true) < $deadline);
            $this->assertTrue($blocked, 'Second connection did not block on real MySQL SQL: '.$sql.' '.$second->getOutput().$second->getErrorOutput());
            $this->assertStringNotContainsString('RESULT ', $second->getOutput());
            $this->barriers[] = ['holderConnectionId' => (int) $firstId[1], 'waiterConnectionId' => (int) $secondId[1],
                'observedWaitMilliseconds' => 150, 'queryKind' => str_starts_with($sql, 'update ') ? 'UPDATE' : 'SELECT FOR UPDATE'];
            $input->write("commit\n");
            $input->close();
            $first->wait();
            $second->wait();

            return [$this->workerResult($first), $this->workerResult($second)];
        } finally {
            $input->close();
            $first->stop(0);
            $second->stop(0);
        }
    }

    private function worker(array $job): Process
    {
        return new Process([PHP_BINARY, __DIR__.'/worker.php', base64_encode(json_encode($job, JSON_THROW_ON_ERROR))], base_path(), timeout: 25);
    }

    private function workerResult(Process $worker): array
    {
        $this->assertSame(0, $worker->getExitCode(), $worker->getOutput().$worker->getErrorOutput());
        $this->assertSame(1, preg_match('/^RESULT (.+)$/m', $worker->getOutput(), $match), $worker->getOutput());

        return json_decode($match[1], true, 512, JSON_THROW_ON_ERROR);
    }
}
