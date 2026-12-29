<?php

namespace App\Modules\Appointment\Tests;

use App\Enums\PaymentStatus;
use App\Enums\PaymentTransactionStatus;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\PaymentTransaction;
use App\Modules\Appointment\Repositories\PaymentRecordRepository;
use App\Modules\Appointment\Repositories\PaymentTransactionRepository;
use App\Modules\Appointment\Services\AppointmentService;
use App\Modules\Payment\Repositories\PaymentRecordRepository as BillingRepository;
use App\Modules\Report\Repositories\PaymentTransactionRepository as RevenueTransactionRepository;
use App\Shared\Support\AppointmentPaymentProcessing;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class AppointmentSepayPaymentTest extends PersonOneModuleTestCase
{
    use DatabaseMigrations;

    public function test_cancelled_and_expired_bills_leave_receivables_but_remain_in_history(): void
    {
        $service = app(AppointmentService::class);
        $billing = app(BillingRepository::class);
        $schedule = $this->schedule();
        foreach (['cancel', 'expire'] as $action) {
            $id = $service->create($this->booking($schedule))['appointmentId'];
            $this->assertCount(1, $billing->findAllByFilters(PaymentStatus::UNPAID, $id, null));
            if ($action === 'cancel') {
                $service->cancel($id);
            } else {
                Carbon::setTestNow('2026-11-17 09:31:00');
                $service->expirePendingPaymentReservations();
            }
            $this->assertCount(0, $billing->findAllByFilters(PaymentStatus::UNPAID, $id, null));
            $this->assertCount(1, $billing->findAllByFilters(null, $id, null));
        }
    }

    private function webhook(array $appointment, array $overrides = []): array
    {
        return $overrides + ['id' => 7001, 'transferType' => 'in', 'transferAmount' => 150000,
            'accountNumber' => '123456', 'content' => 'Payment '.$appointment['appointmentCode'],
            'transactionDate' => '2026-11-17 09:00:00'];
    }

    public function test_bidv_live_webhook_requires_matching_va_and_separate_secret(): void
    {
        config(['sepay.mode' => 'live', 'sepay.bank' => 'BIDV', 'sepay.account-number' => '123456',
            'sepay.virtual-account' => '96247EXAMPLE', 'sepay.live-webhook-secret' => 'live-test-only']);
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $payload = $this->webhook($appointment, ['gateway' => 'BIDV', 'subAccount' => '96247EXAMPLE']);
        $this->getJson('/api/payment-records/sepay/config', $this->auth('ACCOUNTANT'))->assertOk()
            ->assertExactJson(['mode' => 'live', 'bank' => 'BIDV', 'account' => '96247EXAMPLE']);
        $this->send($payload)->assertBadRequest();
        $headers = ['Authorization' => 'Apikey live-test-only'];
        $this->postJson('/api/appointments/sepay/webhook', array_replace($payload, ['subAccount' => '96247WRONG']), $headers)->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 0);
        $this->postJson('/api/appointments/sepay/webhook', $payload, $headers)->assertOk();
        $this->postJson('/api/appointments/sepay/webhook', $payload, $headers)->assertOk();
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->assertSame('96247EXAMPLE', PaymentTransaction::firstOrFail()->getAttribute('account_number'));
        $this->assertSame('150000.00', Appointment::findOrFail($appointment['appointmentId'])->paymentRecord->getAttribute('received_amount'));
    }

    public function test_live_webhook_accepts_bank_message_without_appointment_hyphen_once(): void
    {
        config(['sepay.mode' => 'live', 'sepay.bank' => 'BIDV', 'sepay.account-number' => '123456',
            'sepay.virtual-account' => '96247EXAMPLE', 'sepay.live-webhook-secret' => 'live-test-only']);
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $compact = str_replace('-', '', $appointment['appointmentCode']);
        $payload = $this->webhook($appointment, [
            'gateway' => 'BIDV', 'subAccount' => '96247EXAMPLE', 'content' => $compact,
        ]);
        $headers = ['Authorization' => 'Apikey live-test-only'];
        $this->postJson('/api/appointments/sepay/webhook', array_replace($payload, ['content' => $compact.'A']), $headers)
            ->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 0);
        $this->postJson('/api/appointments/sepay/webhook', $payload, $headers)->assertOk();
        $this->postJson('/api/appointments/sepay/webhook', $payload, $headers)->assertOk();
        $this->assertDatabaseCount('payment_transaction', 1);
        $stored = Appointment::findOrFail($appointment['appointmentId']);
        $this->assertSame('CONFIRMED', $stored->getAttribute('status')->value);
        $this->assertSame('150000.00', $stored->paymentRecord->getAttribute('received_amount'));
    }

    public function test_live_webhook_rejects_invalid_or_conflicting_references_before_recording_money(): void
    {
        config(['sepay.mode' => 'live', 'sepay.bank' => 'BIDV', 'sepay.account-number' => '123456',
            'sepay.virtual-account' => '96247EXAMPLE', 'sepay.live-webhook-secret' => 'live-test-only']);
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $canonical = $appointment['appointmentCode'];
        $compact = str_replace('-', '', $canonical);
        $payload = $this->webhook($appointment, ['gateway' => 'BIDV', 'subAccount' => '96247EXAMPLE']);
        $headers = ['Authorization' => 'Apikey live-test-only'];
        foreach ([
            ['content' => $canonical.'X'],
            ['content' => 'X'.$canonical],
            ['content' => 'APT-ABCDEFß'],
            ['content' => substr($compact, 0, -1)],
            ['content' => $compact.'A'],
            ['content' => $compact.' PR-12'],
            ['content' => $compact, 'description' => 'MR-12'],
            ['content' => $compact, 'code' => 'DK12'],
            ['content' => 'DK'.($appointment['appointmentId'] + 1)],
            ['transferAmount' => 150000.9],
            ['transferAmount' => '1.5e100'],
        ] as $invalid) {
            $this->postJson('/api/appointments/sepay/webhook', $invalid + $payload, $headers)->assertBadRequest();
        }
        $this->assertDatabaseCount('payment_transaction', 0);
        $this->assertDatabaseHas('appointment', ['status' => 'PENDING']);

        $this->postJson('/api/appointments/sepay/webhook', [
            'content' => ' '.strtolower($compact).' ',
            'description' => $canonical,
            'code' => $compact,
            'transferAmount' => '150000.00',
        ] + $payload, $headers)->assertOk()->assertJsonPath('appointmentId', $appointment['appointmentId']);
        $this->postJson('/api/appointments/sepay/webhook', [
            'content' => 'DK'.($appointment['appointmentId'] + 1),
        ] + $payload, $headers)->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->assertDatabaseHas('payment_record', ['payment_status' => 'PAID', 'received_amount' => '150000.00']);
    }

    private function send(array $payload): TestResponse
    {
        return $this->postJson('/api/appointments/sepay/webhook', $payload, ['X-Secret-Key' => 'webhook-test-secret']);
    }

    private function processing(PaymentTransaction $transaction): array
    {
        return AppointmentPaymentProcessing::read($transaction)['processing'];
    }

    public function test_late_payment_after_slot_is_rebooked_is_saved_for_refund_once(): void
    {
        $service = app(AppointmentService::class);
        $schedule = $this->schedule(['max_capacity' => 1]);
        $first = $service->create($this->booking($schedule));
        Carbon::setTestNow('2026-11-17 09:31:00');
        $service->expirePendingPaymentReservations();
        Carbon::setTestNow('2026-11-17 09:35:00');
        $otherPatient = Patient::create(['full_name' => 'Second patient']);
        $second = $service->create($this->booking($schedule, ['patientId' => $otherPatient->patient_id]));
        Carbon::setTestNow('2026-11-17 09:40:00');
        $payload = $this->webhook($first, ['transactionDate' => '2026-11-17 09:40:00']);
        $this->send($payload)->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $transaction = PaymentTransaction::firstOrFail();
        $this->assertSame(PaymentTransactionStatus::PENDING, $transaction->getAttribute('process_status'));
        $this->assertSame('150000.00', $transaction->getAttribute('transfer_amount'));
        $this->assertSame('2026-11-17 09:40:00', $transaction->getAttribute('transaction_date')->format('Y-m-d H:i:s'));
        $this->assertSame($first['appointmentId'], $transaction->paymentRecord->appointment_id);
        $this->assertSame($payload['content'], AppointmentPaymentProcessing::read($transaction)['payload']['content']);
        $this->assertNotNull($this->processing($transaction)['reason']);
        $this->send(array_replace($payload, ['transferAmount' => 1, 'content' => 'changed replay']))
            ->assertOk()->assertJsonPath('paymentTransactionId', $transaction->getKey())->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $service->expirePendingPaymentReservations();
        $old = Appointment::findOrFail($first['appointmentId']);
        $new = Appointment::findOrFail($second['appointmentId']);
        $this->assertSame('PAYMENT_EXPIRED', $old->getAttribute('status')->value);
        $this->assertNull($old->getAttribute('paid_at'));
        $this->assertNull($old->sepay_transaction_id);
        $this->assertSame('UNPAID', $old->paymentRecord->getAttribute('payment_status')->value);
        $this->assertSame('0.00', $old->paymentRecord->getAttribute('received_amount'));
        $this->assertSame('PENDING', $new->getAttribute('status')->value);
        $this->assertSame(0, $new->version_number);
        $this->assertSame(1, $schedule->fresh()->current_booking_count);
        $this->assertSame(2, $schedule->fresh()->last_queue_number);
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->assertSame('150000.00', $transaction->fresh()->getAttribute('transfer_amount'));
        $this->assertCount(0, app(RevenueTransactionRepository::class)->findSuccessfulRevenueTransactions(
            PaymentTransactionStatus::SUCCESS, '2026-11-17 00:00:00', '2026-11-18 00:00:00', null,
        ));
        $this->getJson('/api/payment-records/'.$old->paymentRecord->payment_record_id, $this->auth('ACCOUNTANT'))
            ->assertOk()->assertJsonPath('receivedAmount', 0)->assertJsonPath('transactions.0.processStatus', 'PENDING')
            ->assertJsonPath('transactions.0.processingStatus', 'PENDING_REFUND');
    }

    public function test_on_time_transfer_with_delayed_webhook_never_revives_expired_reservation(): void
    {
        $service = app(AppointmentService::class);
        $appointment = $service->create($this->booking($this->schedule()));
        Carbon::setTestNow('2026-11-17 09:31:00');
        $service->expirePendingPaymentReservations();
        Carbon::setTestNow('2026-11-17 09:40:00');
        $this->send($this->webhook($appointment, ['transactionDate' => '2026-11-17 09:29:00']))
            ->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $transaction = PaymentTransaction::firstOrFail();
        $this->assertSame('09:29:00', $transaction->getAttribute('transaction_date')->format('H:i:s'));
        $this->assertSame('2026-11-17T09:40:00+07:00', $this->processing($transaction)['receivedAt']);
        $this->assertSame('PAYMENT_EXPIRED', $transaction->paymentRecord->appointment->getAttribute('status')->value);
        $this->assertSame(0, $transaction->paymentRecord->appointment->doctorSchedule->current_booking_count);
        $this->assertSame(PaymentTransactionStatus::PENDING, $transaction->getAttribute('process_status'));
    }

    public function test_cancelled_appointment_payment_is_saved_for_refund(): void
    {
        $service = app(AppointmentService::class);
        $appointment = $service->create($this->booking($this->schedule()));
        $service->cancel($appointment['appointmentId']);
        $this->send($this->webhook($appointment))->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $stored = Appointment::findOrFail($appointment['appointmentId']);
        $this->assertSame('CANCELLED', $stored->getAttribute('status')->value);
        $this->assertSame(0, $stored->doctorSchedule->current_booking_count);
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_different_transfer_after_success_is_a_separate_refund_not_a_replay(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $this->send($this->webhook($appointment))->assertOk();
        $this->send($this->webhook($appointment, ['id' => 7002]))->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $this->assertDatabaseCount('payment_transaction', 2);
        $this->assertSame(1, PaymentTransaction::where('process_status', 'SUCCESS')->count());
        $this->assertSame(1, PaymentTransaction::where('process_status', 'PENDING')->count());
        $this->assertSame('150000.00', Appointment::findOrFail($appointment['appointmentId'])->paymentRecord->getAttribute('received_amount'));
    }

    public function test_unmatched_transfer_is_not_acknowledged_without_an_invoice(): void
    {
        $this->send($this->webhook(['appointmentCode' => 'APT-FFFFFFFF']))->assertNotFound();
        $this->assertDatabaseCount('payment_transaction', 0);
    }

    public function test_invalid_authentication_or_missing_transaction_id_never_records_money(): void
    {
        $payload = $this->webhook(['appointmentCode' => 'APT-FFFFFFFF']);
        $this->postJson('/api/appointments/sepay/webhook', $payload)->assertBadRequest();
        $this->send(array_replace($payload, ['id' => null]))->assertBadRequest()->assertContent('SePay transaction ID is required');
        $this->send(array_replace($payload, ['transferType' => 'out']))->assertBadRequest();
        $this->send(array_replace($payload, ['accountNumber' => 'wrong']))->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 0);
    }

    public function test_database_failure_rolls_back_application_but_keeps_committed_money_for_retry(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $repository = $this->createPartialMock(PaymentRecordRepository::class, ['save']);
        $invocations = $this->exactly(2);
        $repository->expects($invocations)->method('save')->willReturnCallback(function ($payment) use ($invocations) {
            if ($invocations->numberOfInvocations() === 1) {
                config(['database.connections.receipt_probe' => config('database.connections.mysql')]);
                $this->assertSame('PENDING', DB::connection('receipt_probe')->table('payment_transaction')->value('process_status'));
                DB::disconnect('receipt_probe');
                (new PaymentRecordRepository)->save($payment);
                throw new RuntimeException('Simulated failure after invoice write');
            }

            return (new PaymentRecordRepository)->save($payment);
        });
        $this->app->instance(PaymentRecordRepository::class, $repository);
        $payload = $this->webhook($appointment);
        $this->send($payload)->assertStatus(500);
        $this->assertSame(0, DB::transactionLevel());
        $transaction = PaymentTransaction::firstOrFail();
        $this->assertSame(PaymentTransactionStatus::PENDING, $transaction->getAttribute('process_status'));
        $this->assertSame('RECEIVED', $this->processing($transaction)['status']);
        $this->assertNull($this->processing($transaction)['processedAt']);
        $this->assertSame('150000.00', $transaction->getAttribute('transfer_amount'));
        $stored = Appointment::findOrFail($appointment['appointmentId']);
        $this->assertSame('PENDING', $stored->getAttribute('status')->value);
        $this->assertNull($stored->getAttribute('paid_at'));
        $this->assertSame('0.00', $stored->paymentRecord->getAttribute('received_amount'));
        $this->send(array_replace($payload, ['transferAmount' => 1, 'content' => 'altered replay']))->assertOk();
        $this->assertSame(PaymentTransactionStatus::SUCCESS, $transaction->fresh()->getAttribute('process_status'));
        $this->assertSame('APPLIED', $this->processing($transaction->fresh())['status']);
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->assertSame('150000.00', $transaction->fresh()->getAttribute('transfer_amount'));
    }

    public function test_finalizing_transaction_failure_rolls_back_invoice_and_appointment(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $repository = $this->createPartialMock(PaymentTransactionRepository::class, ['save']);
        $repository->expects($this->once())->method('save')->willReturnCallback(function ($transaction) {
            (new PaymentTransactionRepository)->save($transaction);
            throw new RuntimeException('Simulated failure finalizing transaction');
        });
        $this->app->instance(PaymentTransactionRepository::class, $repository);
        $this->send($this->webhook($appointment))->assertStatus(500);
        $stored = Appointment::findOrFail($appointment['appointmentId']);
        $this->assertSame('PENDING', $stored->getAttribute('status')->value);
        $this->assertSame(0, $stored->version_number);
        $this->assertNull($stored->getAttribute('paid_at'));
        $this->assertNull($stored->sepay_transaction_id);
        $this->assertSame('UNPAID', $stored->paymentRecord->getAttribute('payment_status')->value);
        $this->assertSame('0.00', $stored->paymentRecord->getAttribute('received_amount'));
        $this->assertSame('RECEIVED', $this->processing(PaymentTransaction::firstOrFail())['status']);
        $this->assertSame(PaymentTransactionStatus::PENDING, PaymentTransaction::firstOrFail()->getAttribute('process_status'));
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_successful_payment_replayed_after_deadline_stays_applied(): void
    {
        $service = app(AppointmentService::class);
        $appointment = $service->create($this->booking($this->schedule()));
        $payload = $this->webhook($appointment);
        $this->send($payload)->assertOk();
        Carbon::setTestNow('2026-11-17 09:40:00');
        $service->expirePendingPaymentReservations();
        $this->send($payload)->assertOk()->assertJsonMissingPath('paymentProcessingStatus');
        $this->assertSame('CONFIRMED', Appointment::findOrFail($appointment['appointmentId'])->getAttribute('status')->value);
        $this->assertSame(PaymentTransactionStatus::SUCCESS, PaymentTransaction::firstOrFail()->getAttribute('process_status'));
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_incoming_insert_failure_is_not_acknowledged_or_applied(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $repository = $this->createPartialMock(PaymentTransactionRepository::class, ['saveIncomingIfAbsent']);
        $repository->expects($this->once())->method('saveIncomingIfAbsent')->willThrowException(new RuntimeException('Incoming insert failed'));
        $this->app->instance(PaymentTransactionRepository::class, $repository);
        $this->send($this->webhook($appointment))->assertStatus(500);
        $this->assertDatabaseCount('payment_transaction', 0);
        $this->assertSame('PENDING', Appointment::findOrFail($appointment['appointmentId'])->getAttribute('status')->value);
    }

    public function test_existing_java_success_transaction_replay_does_not_require_new_metadata(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $this->send($this->webhook($appointment))->assertOk();
        $transaction = PaymentTransaction::firstOrFail();
        $transaction->raw_data = '{"id":7001,"content":"legacy Java payload"}';
        $transaction->save();
        $this->send($this->webhook($appointment, ['content' => 'invalid code', 'transferAmount' => 1]))->assertOk();
        $this->assertSame('{"id":7001,"content":"legacy Java payload"}', $transaction->fresh()->raw_data);
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_existing_java_pending_transaction_is_not_assumed_successful(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $stored = Appointment::findOrFail($appointment['appointmentId']);
        PaymentTransaction::create(['payment_record_id' => $stored->paymentRecord->payment_record_id,
            'sepay_transaction_id' => '7001', 'gateway' => 'SEPAY', 'transfer_amount' => '150000',
            'process_status' => 'PENDING', 'raw_data' => '{"id":7001}']);
        $this->send($this->webhook($appointment))->assertBadRequest()->assertContent('SePay transaction requires manual reconciliation');
        $this->assertSame('PENDING', $stored->fresh()->getAttribute('status')->value);
        $this->assertSame('0.00', $stored->fresh()->paymentRecord->getAttribute('received_amount'));
        $this->assertSame('{"id":7001}', PaymentTransaction::firstOrFail()->raw_data);
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_scheduler_recovers_interrupted_payment_only_once(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $repository = $this->createPartialMock(PaymentRecordRepository::class, ['save']);
        $repository->expects($this->once())->method('save')->willThrowException(new RuntimeException('Temporary failure'));
        $this->app->instance(PaymentRecordRepository::class, $repository);
        $this->send($this->webhook($appointment))->assertStatus(500);
        $this->app->forgetInstance(PaymentRecordRepository::class);
        $service = app(AppointmentService::class);
        $this->assertSame('RECEIVED', $service->getById($appointment['appointmentId'])['paymentProcessingStatus']);
        $this->artisan('appointments:retry-sepay')->assertExitCode(0);
        $this->artisan('appointments:retry-sepay')->assertExitCode(0);
        $result = $service->getById($appointment['appointmentId']);
        $this->assertSame('PAID', $result['paymentStatus']);
        $this->assertSame('CONFIRMED', $result['status']);
        $this->assertSame('APPLIED', $this->processing(PaymentTransaction::firstOrFail())['status']);
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_delayed_notification_accepts_on_time_transfer_while_slot_is_held(): void
    {
        $service = app(AppointmentService::class);
        $appointment = $service->create($this->booking($this->schedule()));
        Carbon::setTestNow('2026-11-17 09:30:05');
        $this->send($this->webhook($appointment, ['transactionDate' => '2026-11-17 09:29:50']))->assertOk();
        $service->expirePendingPaymentReservations();
        $this->assertSame('CONFIRMED', $service->getById($appointment['appointmentId'])['status']);
        $this->assertSame(1, Appointment::firstOrFail()->doctorSchedule->current_booking_count);
    }

    public function test_transfer_at_deadline_is_not_applied_by_retry(): void
    {
        $service = app(AppointmentService::class);
        $appointment = $service->create($this->booking($this->schedule()));
        Carbon::setTestNow('2026-11-17 09:30:05');
        $this->send($this->webhook($appointment, ['transactionDate' => '2026-11-17 09:30:00']))
            ->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $this->artisan('appointments:retry-sepay')->assertExitCode(0);
        $result = $service->getById($appointment['appointmentId']);
        $this->assertSame('PENDING_REFUND', $result['paymentProcessingStatus']);
        $this->assertSame('PAYMENT_EXPIRED', $result['status']);
        $this->assertTrue($result['paymentExpired']);
    }

    public function test_received_payment_retried_after_expiry_becomes_pending_refund(): void
    {
        $appointment = app(AppointmentService::class)->create($this->booking($this->schedule()));
        $repository = $this->createPartialMock(PaymentRecordRepository::class, ['save']);
        $repository->expects($this->once())->method('save')->willThrowException(new RuntimeException('Invoice temporarily unavailable'));
        $this->app->instance(PaymentRecordRepository::class, $repository);
        $payload = $this->webhook($appointment);
        $this->send($payload)->assertStatus(500);
        $this->assertSame('RECEIVED', $this->processing(PaymentTransaction::firstOrFail())['status']);
        Carbon::setTestNow('2026-11-17 09:40:00');
        $this->send($payload)->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');
        $stored = Appointment::findOrFail($appointment['appointmentId']);
        $this->assertSame('PAYMENT_EXPIRED', $stored->getAttribute('status')->value);
        $this->assertSame(0, $stored->doctorSchedule->current_booking_count);
        $this->assertSame('0.00', $stored->paymentRecord->getAttribute('received_amount'));
        $this->assertSame('PENDING', PaymentTransaction::firstOrFail()->getAttribute('process_status')->value);
        $this->assertDatabaseCount('payment_transaction', 1);
    }
}
