<?php

namespace App\Modules\Payment\Tests;

use App\Enums\PaymentTransactionStatus;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\PaymentTransaction;
use App\Modules\Appointment\Services\AppointmentService;
use App\Modules\Payment\Jobs\RefundJob;
use App\Modules\Payment\Services\AppointmentRefundService;
use App\Shared\Support\AppointmentPaymentProcessing;
use Illuminate\Contracts\Queue\Job;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Queue\QueueManager;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schedule;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class AppointmentRefundTest extends PersonOneModuleTestCase
{
    use DatabaseMigrations;

    private const BANK_ID = 'f9e8d7c6-b5a4-4210-bedc-ba0987654321';

    private const PROVIDER_ID = 'a1b2c3d4-e5f6-4890-abcd-ef1234567890';

    private int $postAttempts = 0;

    private bool $failCompletionWrite = false;

    private QueueManager $realQueue;

    protected function setUp(): void
    {
        parent::setUp();
        config(['sepay.refund.enabled' => true, 'sepay.refund.automatic' => false,
            'sepay.refund.api-base-url' => 'https://sepay.test/v2', 'sepay.refund.api-token' => 'mock-refund-token',
            'sepay.refund.bank-account-id' => self::BANK_ID, 'sepay.refund.queue-connection' => 'database']);
        $this->realQueue = Queue::getFacadeRoot();
        Queue::fake([RefundJob::class]);
        Http::fake([]);
        Http::preventStrayRequests();
    }

    private function latePayment(): PaymentTransaction
    {
        $service = app(AppointmentService::class);
        $appointment = $service->create($this->booking($this->schedule(['max_capacity' => 1])));
        Carbon::setTestNow('2026-11-17 09:11:00');
        $service->expirePendingPaymentReservations();
        Carbon::setTestNow('2026-11-17 09:20:00');
        $this->postJson('/api/appointments/sepay/webhook', ['id' => 9001, 'transferType' => 'in',
            'transferAmount' => 150000, 'accountNumber' => '123456', 'gateway' => 'VietinBank',
            'content' => $appointment['appointmentCode'], 'referenceCode' => 'FT-REFUND-9001',
            'transactionDate' => '2026-11-17 09:20:00'], ['X-Secret-Key' => 'webhook-test-secret'])
            ->assertOk()->assertJsonPath('paymentProcessingStatus', 'PENDING_REFUND');

        return PaymentTransaction::firstOrFail();
    }

    private function url(PaymentTransaction $transaction): string
    {
        return '/api/payment-records/transactions/'.$transaction->transaction_id.'/refund';
    }

    private function metadata(PaymentTransaction $transaction): array
    {
        return AppointmentPaymentProcessing::read($transaction->fresh());
    }

    private function providerRow(array $overrides = []): array
    {
        return $overrides + ['id' => self::PROVIDER_ID, 'bank_account_id' => self::BANK_ID,
            'account_number' => '123456', 'transfer_type' => 'in', 'amount_in' => 150000,
            'reference_number' => 'FT-REFUND-9001'];
    }

    private function providerRefund(string $status = 'pending', array $overrides = []): array
    {
        return ['status' => 'success', 'data' => $overrides + ['refund_id' => 'RF-MOCK-1',
            'transaction_id' => self::PROVIDER_ID, 'amount' => 150000, 'currency' => 'VND', 'status' => $status]];
    }

    private function fakeSepay(string $created = 'pending', string $polled = 'succeeded'): void
    {
        Http::fake(function (Request $request) use ($created, $polled) {
            $this->assertSame(0, DB::transactionLevel(), 'No DB transaction may stay open while calling SePay');
            $path = parse_url($request->url(), PHP_URL_PATH);
            if ($request->method() === 'GET' && $path === '/v2/transactions') {
                return Http::response(['status' => 'success', 'data' => [$this->providerRow()],
                    'meta' => ['pagination' => ['has_more' => false]]]);
            }
            if ($request->method() === 'POST' && $path === '/v2/transactions/'.self::PROVIDER_ID.'/refund') {
                return Http::response($this->providerRefund($created));
            }
            if ($request->method() === 'GET' && $path === '/v2/bank-accounts/'.self::BANK_ID.'/refunds/RF-MOCK-1') {
                return Http::response($this->providerRefund($polled));
            }
            throw new RuntimeException('Unexpected mock SePay request: '.$request->method().' '.$path);
        });
    }

    public function test_accountant_requests_refund_once_without_making_a_bank_call(): void
    {
        $transaction = $this->latePayment();
        $first = $this->postJson($this->url($transaction), ['note' => 'Late payment', 'refundAmount' => 1], $this->auth('ACCOUNTANT'))
            ->assertStatus(202)->assertJsonPath('refund.amount', 150000)->assertJsonPath('queued', true)->json();
        $this->postJson($this->url($transaction), ['note' => 'Repeated click'], $this->auth('ACCOUNTANT'))
            ->assertStatus(202)->assertJsonPath('queued', false)->assertJsonPath('refund.idempotencyKey', $first['refund']['idempotencyKey']);
        $this->assertSame($this->account('ACCOUNTANT')->account_id, $first['refund']['requestedByAccountId']);
        $this->assertSame('Late payment', $this->metadata($transaction)['refund']['note']);
        Queue::assertPushed(RefundJob::class, 1);
        Queue::assertPushed(RefundJob::class, fn ($job) => $job->transactionId === $transaction->transaction_id
            && $job->connection === 'database' && $job->queue === 'refunds');
        Http::assertNothingSent();
        $this->assertDatabaseCount('payment_transaction', 1);
    }

    public function test_automatic_webhook_dispatch_and_scheduler_recovery_keep_the_same_key(): void
    {
        config(['sepay.refund.automatic' => true]);
        $transaction = $this->latePayment();
        $key = $this->metadata($transaction)['refund']['idempotencyKey'];
        Queue::assertPushed(RefundJob::class, 1);
        $this->artisan('payments:dispatch-pending-refunds')->assertExitCode(0);
        Queue::assertPushed(RefundJob::class, 1);
        Carbon::setTestNow('2026-11-17 09:21:01');
        $this->artisan('payments:dispatch-pending-refunds')->assertExitCode(0);
        Queue::assertPushed(RefundJob::class, 2);
        $this->assertSame($key, $this->metadata($transaction)['refund']['idempotencyKey']);
        Http::assertNothingSent();
        $event = collect(Schedule::events())->first(fn ($event) => str_contains($event->command ?? '', 'payments:dispatch-pending-refunds'));
        $this->assertSame('* * * * *', $event->expression);
        $this->assertTrue($event->withoutOverlapping);
    }

    public function test_pending_then_succeeded_refund_does_not_change_rebooked_appointment_or_revenue(): void
    {
        $transaction = $this->latePayment();
        $original = $transaction->paymentRecord->appointment;
        $patient = Patient::create(['full_name' => 'Replacement patient']);
        $replacement = app(AppointmentService::class)->create($this->booking($original->doctorSchedule, ['patientId' => $patient->patient_id]));
        $this->postJson($this->url($transaction), ['note' => null], $this->auth('ACCOUNTANT'))->assertStatus(202);
        $this->fakeSepay();
        $queueJob = $this->createMock(Job::class);
        $queueJob->expects($this->once())->method('release')->with(60);
        $job = new RefundJob($transaction->transaction_id);
        $job->setJob($queueJob);
        $job->handle(app(AppointmentRefundService::class));
        $this->assertSame('PENDING_REFUND', $this->metadata($transaction)['processing']['status']);
        $this->assertSame('pending', $this->metadata($transaction)['refund']['providerStatus']);
        $this->assertNull($this->metadata($transaction)['refund']['completedAt']);
        Http::assertSentCount(2);
        Carbon::setTestNow('2026-11-17 09:21:00');
        (new RefundJob($transaction->transaction_id))->handle(app(AppointmentRefundService::class));
        Http::assertSentCount(3);
        $this->getJson($this->url($transaction), $this->auth('ACCOUNTANT'))->assertOk()
            ->assertJsonPath('processingStatus', 'REFUNDED')->assertJsonPath('refund.providerStatus', 'succeeded');
        $this->assertSame(PaymentTransactionStatus::PENDING, $transaction->fresh()->getAttribute('process_status'));
        $this->assertSame('PAYMENT_EXPIRED', $original->fresh()->getAttribute('status')->value);
        $this->assertSame('UNPAID', $original->fresh()->paymentRecord->getAttribute('payment_status')->value);
        $this->assertSame('0.00', $original->fresh()->paymentRecord->getAttribute('received_amount'));
        $this->assertSame('PENDING', Appointment::findOrFail($replacement['appointmentId'])->getAttribute('status')->value);
        $this->assertSame(1, $original->doctorSchedule->fresh()->current_booking_count);
        $this->assertSame(0, PaymentTransaction::where('process_status', 'SUCCESS')->count());
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->postJson($this->url($transaction), ['note' => null], $this->auth('ADMIN'))->assertOk()->assertJsonPath('processingStatus', 'REFUNDED');
        $this->assertFalse(app(AppointmentRefundService::class)->process($transaction->transaction_id));
        Http::assertSentCount(3);
    }

    public function test_post_timeout_retries_the_same_key_and_original_amount(): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $request = $service->requestRefund($transaction->transaction_id);
        Http::fake(function (Request $http) {
            if ($http->method() === 'GET') {
                return Http::response(['status' => 'success', 'data' => [$this->providerRow()],
                    'meta' => ['pagination' => ['has_more' => false]]]);
            }
            $this->postAttempts++;
            if ($this->postAttempts === 1) {
                throw new ConnectionException('Mock timeout after provider accepted the request');
            }

            return Http::response($this->providerRefund('succeeded'));
        });
        $this->assertTrue($service->process($transaction->transaction_id));
        $this->assertSame('unknown', $this->metadata($transaction)['refund']['providerStatus']);
        $this->assertSame(self::PROVIDER_ID, $this->metadata($transaction)['refund']['providerTransactionId']);
        Carbon::setTestNow('2026-11-17 09:21:00');
        $this->assertFalse($service->process($transaction->transaction_id));
        $this->assertSame('REFUNDED', $this->metadata($transaction)['processing']['status']);
        $this->assertSame(2, $this->postAttempts);
        Http::assertSent(fn ($http) => $http->method() === 'POST'
            && $http->header('X-Idempotency-Key') === [$request['refund']['idempotencyKey']]
            && $http['refund_amount'] === 150000 && str_contains($http->url(), self::PROVIDER_ID));
        $this->assertSame($request['refund']['idempotencyKey'], $this->metadata($transaction)['refund']['idempotencyKey']);
    }

    public function test_second_worker_cannot_send_a_refund_while_the_first_lease_is_active(): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $service->requestRefund($transaction->transaction_id);
        Http::fake(function (Request $http) use ($service, $transaction) {
            $this->assertFalse($service->process($transaction->transaction_id));
            if ($http->method() === 'GET') {
                return Http::response(['status' => 'success', 'data' => [$this->providerRow()],
                    'meta' => ['pagination' => ['has_more' => false]]]);
            }

            return Http::response($this->providerRefund('succeeded'));
        });
        $this->assertFalse($service->process($transaction->transaction_id));
        Http::assertSentCount(2);
        $this->assertSame(1, $this->metadata($transaction)['refund']['attempts']);
    }

    #[DataProvider('badLookupRows')]
    public function test_mismatched_or_ambiguous_lookup_never_sends_money(array $overrides, bool $duplicate): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $service->requestRefund($transaction->transaction_id);
        $rows = [$this->providerRow($overrides)];
        if ($duplicate) {
            $rows[] = $this->providerRow();
        }
        Http::fake(['https://sepay.test/v2/transactions?*' => Http::response(['status' => 'success',
            'data' => $rows, 'meta' => ['pagination' => ['has_more' => false]]])]);
        $this->assertFalse($service->process($transaction->transaction_id));
        Http::assertSentCount(1);
        Http::assertNotSent(fn ($http) => $http->method() === 'POST');
        $this->assertSame('review_required', $this->metadata($transaction)['refund']['providerStatus']);
        $this->assertSame('PENDING_REFUND', $this->metadata($transaction)['processing']['status']);
    }

    public static function badLookupRows(): iterable
    {
        yield 'wrong amount' => [['amount_in' => 149999], false];
        yield 'wrong account' => [['account_number' => 'wrong'], false];
        yield 'wrong reference' => [['reference_number' => 'wrong'], false];
        yield 'wrong bank UUID' => [['bank_account_id' => 'wrong'], false];
        yield 'outgoing transfer' => [['transfer_type' => 'out'], false];
        yield 'numeric webhook ID is not a v2 UUID' => [['id' => '9001'], false];
        yield 'ambiguous reference' => [[], true];
    }

    #[DataProvider('providerOutcomes')]
    public function test_provider_failures_or_mismatched_success_never_mark_refunded(int $httpStatus, array $override, bool $retry): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $service->requestRefund($transaction->transaction_id);
        Http::fake(function (Request $http) use ($httpStatus, $override) {
            if ($http->method() === 'GET') {
                return Http::response(['status' => 'success', 'data' => [$this->providerRow()],
                    'meta' => ['pagination' => ['has_more' => false]]]);
            }

            return Http::response($httpStatus === 200 ? $this->providerRefund('succeeded', $override) : $override, $httpStatus);
        });
        $this->assertSame($retry, $service->process($transaction->transaction_id));
        $this->assertSame('PENDING_REFUND', $this->metadata($transaction)['processing']['status']);
        $this->assertNull($this->metadata($transaction)['refund']['completedAt']);
        $this->assertSame('PENDING', $transaction->fresh()->getAttribute('process_status')->value);
    }

    public static function providerOutcomes(): iterable
    {
        yield 'unsupported bank' => [422, ['error_code' => 'unsupported_bank'], false];
        yield 'bank still processing' => [503, ['error_code' => 'vietinbank_map_connection_error'], true];
        yield 'unknown server failure' => [500, ['error_code' => 'unexpected_error'], true];
        yield 'provider failed' => [200, ['status' => 'failed'], false];
        yield 'provider rejected' => [200, ['status' => 'rejected'], false];
        yield 'wrong refunded amount' => [200, ['amount' => 1], false];
        yield 'wrong transaction' => [200, ['transaction_id' => 'wrong'], false];
        yield 'wrong currency' => [200, ['currency' => 'USD'], false];
    }

    public function test_database_failure_after_remote_success_reuses_the_original_key_on_recovery(): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $request = $service->requestRefund($transaction->transaction_id);
        $this->fakeSepay('succeeded');
        $this->failCompletionWrite = true;
        DB::connection()->beforeExecuting(function (string $sql, array $bindings): void {
            if ($this->failCompletionWrite && str_starts_with(strtolower($sql), 'update `payment_transaction`')) {
                foreach ($bindings as $binding) {
                    if (is_string($binding) && str_contains($binding, '"status":"REFUNDED"')) {
                        throw new RuntimeException('Mock persistence failure after refund succeeded');
                    }
                }
            }
        });
        try {
            $service->process($transaction->transaction_id);
            $this->fail('Expected the refund result write to fail');
        } catch (RuntimeException $e) {
            $this->assertSame('Mock persistence failure after refund succeeded', $e->getMessage());
        }
        $this->assertSame('PENDING_REFUND', $this->metadata($transaction)['processing']['status']);
        $this->assertSame(self::PROVIDER_ID, $this->metadata($transaction)['refund']['providerTransactionId']);
        $this->failCompletionWrite = false;
        Carbon::setTestNow('2026-11-17 09:21:01');
        $this->assertFalse($service->process($transaction->transaction_id));
        $this->assertSame('REFUNDED', $this->metadata($transaction)['processing']['status']);
        $posts = Http::recorded(fn ($http) => $http->method() === 'POST')->values();
        $this->assertCount(2, $posts);
        $this->assertSame($posts[0][0]->header('X-Idempotency-Key'), $posts[1][0]->header('X-Idempotency-Key'));
        $this->assertSame([$request['refund']['idempotencyKey']], $posts[1][0]->header('X-Idempotency-Key'));
    }

    public function test_queue_failure_keeps_a_durable_request_for_scheduler_recovery(): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $dispatcher = Bus::getFacadeRoot();
        Bus::shouldReceive('dispatch')->once()->andThrow(new RuntimeException('Mock queue unavailable'));
        try {
            $service->requestRefund($transaction->transaction_id);
            $this->fail('Expected enqueue failure');
        } catch (RuntimeException $e) {
            $this->assertSame('Mock queue unavailable', $e->getMessage());
        } finally {
            Bus::swap($dispatcher);
        }
        $key = $this->metadata($transaction)['refund']['idempotencyKey'];
        Carbon::setTestNow('2026-11-17 09:21:01');
        $this->artisan('payments:dispatch-pending-refunds')->assertExitCode(0);
        Queue::assertPushed(RefundJob::class, 1);
        $this->assertSame($key, $this->metadata($transaction)['refund']['idempotencyKey']);
        Http::assertNothingSent();
    }

    public function test_unauthorized_users_cannot_request_or_read_refunds(): void
    {
        $transaction = $this->latePayment();
        $this->postJson($this->url($transaction), [])->assertUnauthorized();
        foreach (['PATIENT', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'TECHNICIAN'] as $role) {
            $this->postJson($this->url($transaction), ['note' => null], $this->auth($role))->assertForbidden();
            $this->getJson($this->url($transaction), $this->auth($role))->assertForbidden();
        }
        Queue::assertNothingPushed();
        Http::assertNothingSent();
        $this->assertArrayNotHasKey('refund', $this->metadata($transaction));
    }

    public function test_disabled_or_sync_configuration_cannot_start_a_refund(): void
    {
        $transaction = $this->latePayment();
        config(['sepay.refund.enabled' => false]);
        $this->postJson($this->url($transaction), ['note' => null], $this->auth('ACCOUNTANT'))->assertBadRequest();
        $this->assertFalse(app(AppointmentRefundService::class)->process($transaction->transaction_id));
        config(['sepay.refund.enabled' => true, 'sepay.refund.queue-connection' => 'sync']);
        $this->postJson($this->url($transaction), ['note' => null], $this->auth('ACCOUNTANT'))->assertBadRequest();
        Queue::assertNothingPushed();
        Http::assertNothingSent();
    }

    public function test_applied_payment_and_invalid_note_cannot_create_refund_requests(): void
    {
        $transaction = $this->latePayment();
        $this->postJson($this->url($transaction), ['note' => str_repeat('x', 501)], $this->auth('ACCOUNTANT'))->assertBadRequest();
        $transaction->process_status = 'SUCCESS';
        $transaction->save();
        $this->postJson($this->url($transaction), ['note' => null], $this->auth('ACCOUNTANT'))->assertBadRequest();
        Queue::assertNothingPushed();
        Http::assertNothingSent();
    }

    public function test_polling_wrong_refund_id_requires_review_instead_of_marking_refunded(): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $service->requestRefund($transaction->transaction_id);
        Http::fake(function (Request $http) {
            $path = parse_url($http->url(), PHP_URL_PATH);
            if ($path === '/v2/transactions') {
                return Http::response(['status' => 'success', 'data' => [$this->providerRow()],
                    'meta' => ['pagination' => ['has_more' => false]]]);
            }

            return Http::response($http->method() === 'POST' ? $this->providerRefund()
                : $this->providerRefund('succeeded', ['refund_id' => 'RF-WRONG']));
        });
        $this->assertTrue($service->process($transaction->transaction_id));
        Carbon::setTestNow('2026-11-17 09:21:00');
        $this->assertFalse($service->process($transaction->transaction_id));
        $this->assertSame('PENDING_REFUND', $this->metadata($transaction)['processing']['status']);
        $this->assertSame('review_required', $this->metadata($transaction)['refund']['providerStatus']);
        $this->assertSame('RF-MOCK-1', $this->metadata($transaction)['refund']['providerRefundId']);
    }

    public function test_webhook_replay_after_refund_never_applies_the_expired_appointment(): void
    {
        $transaction = $this->latePayment();
        $service = app(AppointmentRefundService::class);
        $service->requestRefund($transaction->transaction_id);
        $this->fakeSepay('succeeded');
        $this->assertFalse($service->process($transaction->transaction_id));
        $payload = $this->metadata($transaction)['payload'];
        $this->postJson('/api/appointments/sepay/webhook', $payload, ['X-Secret-Key' => 'webhook-test-secret'])
            ->assertOk()->assertJsonPath('paymentProcessingStatus', 'REFUNDED');
        $this->assertSame('PAYMENT_EXPIRED', $transaction->paymentRecord->appointment->fresh()->getAttribute('status')->value);
        $this->assertSame('0.00', $transaction->paymentRecord->fresh()->getAttribute('received_amount'));
        $this->assertDatabaseCount('payment_transaction', 1);
        Http::assertSentCount(2);
    }

    public function test_database_queue_worker_executes_serialized_job_with_mock_sepay(): void
    {
        $transaction = $this->latePayment();
        Queue::swap($this->realQueue);
        $this->fakeSepay('succeeded');
        $this->postJson($this->url($transaction), ['note' => 'Database queue mock test'], $this->auth('ACCOUNTANT'))->assertStatus(202);
        $this->assertDatabaseCount('jobs', 1);
        $this->artisan('queue:work', ['connection' => 'database', '--queue' => 'refunds', '--once' => true,
            '--tries' => 5, '--timeout' => 45])->assertExitCode(0);
        $this->assertDatabaseCount('jobs', 0);
        $this->assertSame(0, DB::table('failed_jobs')->count(), DB::table('failed_jobs')->value('exception') ?? '');
        $this->assertSame('REFUNDED', $this->metadata($transaction)['processing']['status']);
        $this->assertSame('succeeded', $this->metadata($transaction)['refund']['providerStatus']);
        Http::assertSentCount(2);
        $this->assertDatabaseCount('payment_transaction', 1);
    }
}
