<?php

namespace App\Modules\Payment\Services;

use App\Enums\AppointmentPaymentProcessingStatus;
use App\Enums\PaymentTransactionStatus;
use App\Models\PaymentTransaction;
use App\Modules\Payment\Exceptions\RefundGatewayException;
use App\Modules\Payment\Jobs\RefundJob;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\AppointmentPaymentProcessing;
use Brick\Math\BigDecimal;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AppointmentRefundService
{
    public function __construct(private SepayRefundGateway $gateway) {}

    public function requestRefund(int $transactionId, ?int $accountId = null, ?string $note = null): array
    {
        $this->assertEnabled();
        $dispatch = false;
        $result = DB::transaction(function () use ($transactionId, $accountId, $note, &$dispatch) {
            $transaction = $this->findForUpdate($transactionId);
            $data = $this->eligibleMetadata($transaction);
            if ($data['processing']['status'] === AppointmentPaymentProcessingStatus::REFUNDED->value) {
                return $this->response($transaction, $data);
            }
            if (! isset($data['refund'])) {
                $data['refund'] = [
                    'idempotencyKey' => 'appointment-refund-'.Str::uuid(),
                    'amount' => BigDecimal::of($transaction->getAttribute('transfer_amount'))->toBigInteger()->toInt(),
                    'currency' => 'VND', 'bankAccountId' => config('sepay.refund.bank-account-id'),
                    'providerTransactionId' => null, 'providerRefundId' => null, 'providerStatus' => 'requested',
                    'requestedByAccountId' => $accountId, 'note' => $note, 'requestedAt' => now()->toIso8601String(),
                    'completedAt' => null, 'lastError' => null, 'attempts' => 0,
                    'leaseToken' => null, 'leaseExpiresAt' => null, 'nextAttemptAt' => now()->toIso8601String(),
                    'lastQueuedAt' => null, 'lastAttemptAt' => null,
                ];
            }
            if (! $this->terminal($data['refund']) && ! $this->future($data['refund']['leaseExpiresAt'])
                && ! $this->future($data['refund']['nextAttemptAt'])
                && ($data['refund']['lastQueuedAt'] === null
                    || Carbon::parse($data['refund']['lastQueuedAt'])->addSeconds($this->retrySeconds())->lessThanOrEqualTo(now()))) {
                $data['refund']['lastQueuedAt'] = now()->toIso8601String();
                $dispatch = true;
            }
            $this->saveMetadata($transaction, $data);

            return $this->response($transaction, $data);
        }, 3);
        // The persisted request is an outbox. The scheduler recovers a failed enqueue.
        if ($dispatch) {
            RefundJob::dispatch($transactionId)->onConnection(config('sepay.refund.queue-connection'))
                ->onQueue(config('sepay.refund.queue'))->afterCommit();
        }

        return $result + ['queued' => $dispatch];
    }

    public function getRefund(int $transactionId): array
    {
        $transaction = PaymentTransaction::find($transactionId)
            ?? throw new ResourceNotFoundException('Payment transaction not found with ID: '.$transactionId);

        return $this->response($transaction, $this->eligibleMetadata($transaction));
    }

    /** True means the job must poll/retry later, using the same persisted key. */
    public function process(int $transactionId): bool
    {
        if (! config('sepay.refund.enabled')) {
            return false;
        }
        $claim = DB::transaction(function () use ($transactionId) {
            $transaction = $this->findForUpdate($transactionId);
            $data = $this->eligibleMetadata($transaction);
            $refund = $data['refund'] ?? null;
            if ($data['processing']['status'] === AppointmentPaymentProcessingStatus::REFUNDED->value
                || $refund === null || $this->terminal($refund) || $this->future($refund['leaseExpiresAt'])
                || $this->future($refund['nextAttemptAt'])) {
                return null;
            }
            $data['refund']['leaseToken'] = (string) Str::uuid();
            $data['refund']['leaseExpiresAt'] = now()->addSeconds(max(60, (int) config('sepay.refund.lease-seconds')))->toIso8601String();
            $data['refund']['lastAttemptAt'] = now()->toIso8601String();
            $data['refund']['attempts']++;
            $this->saveMetadata($transaction, $data);

            return ['transaction' => $transaction, 'refund' => $data['refund']];
        }, 3);
        if ($claim === null) {
            return false;
        }
        $refund = $claim['refund'];
        try {
            if ($refund['providerRefundId'] !== null) {
                $result = $this->gateway->getRefund($refund);
            } else {
                if ($refund['providerTransactionId'] === null) {
                    $refund['providerTransactionId'] = $this->gateway->resolveTransaction($claim['transaction'], $refund);
                    // Persist the v2 UUID BEFORE sending money. A stale worker must stop.
                    if (! $this->saveProgress($transactionId, $refund, ['providerTransactionId' => $refund['providerTransactionId']], false)) {
                        return false;
                    }
                }
                $result = $this->gateway->createRefund($refund);
            }
            $lastError = in_array($result['providerStatus'], ['failed', 'rejected'], true)
                ? 'SePay refund reported '.$result['providerStatus'] : null;
            $this->saveProgress($transactionId, $refund, $result + ['lastError' => $lastError], true);

            return $result['providerStatus'] === 'pending';
        } catch (RefundGatewayException $e) {
            $this->saveProgress($transactionId, $refund, [
                'providerStatus' => $e->retryable ? 'unknown' : 'review_required', 'lastError' => $e->getMessage(),
            ], true);

            return $e->retryable;
        }
    }

    public function dispatchDueRefunds(): int
    {
        if (! config('sepay.refund.enabled')) {
            return 0;
        }
        $queued = 0;
        // raw_data is TEXT and legacy Java data need not be valid JSON; decode in PHP.
        PaymentTransaction::where('process_status', PaymentTransactionStatus::PENDING->value)
            ->whereNotNull('sepay_transaction_id')->chunkById(100, function ($transactions) use (&$queued) {
                foreach ($transactions as $transaction) {
                    $data = AppointmentPaymentProcessing::read($transaction);
                    if (($data['processing']['status'] ?? null) === AppointmentPaymentProcessingStatus::PENDING_REFUND->value
                        && (isset($data['refund']) || config('sepay.refund.automatic'))) {
                        $result = $this->requestRefund($transaction->transaction_id);
                        $queued += $result['queued'] ? 1 : 0;
                    }
                }
            }, 'transaction_id');

        return $queued;
    }

    private function saveProgress(int $transactionId, array $claim, array $changes, bool $release): bool
    {
        return DB::transaction(function () use ($transactionId, $claim, $changes, $release) {
            $transaction = $this->findForUpdate($transactionId);
            $data = $this->eligibleMetadata($transaction);
            if ($data['processing']['status'] !== AppointmentPaymentProcessingStatus::PENDING_REFUND->value
                || ($data['refund']['leaseToken'] ?? null) !== $claim['leaseToken']) {
                return false;
            }
            $data['refund'] = array_replace($data['refund'], $changes);
            if ($release) {
                $data['refund']['leaseToken'] = null;
                $data['refund']['leaseExpiresAt'] = null;
                $data['refund']['nextAttemptAt'] = now()->addSeconds($this->retrySeconds())->toIso8601String();
            }
            if ($data['refund']['providerStatus'] === 'succeeded') {
                $data['processing']['status'] = AppointmentPaymentProcessingStatus::REFUNDED->value;
                $data['processing']['processedAt'] = now()->toIso8601String();
                $data['refund']['completedAt'] = now()->toIso8601String();
                $data['refund']['nextAttemptAt'] = null;
            }
            if ($this->terminal($data['refund'])) {
                $data['refund']['nextAttemptAt'] = null;
            }
            $this->saveMetadata($transaction, $data);

            return true;
        }, 3);
    }

    private function assertEnabled(): void
    {
        if (! config('sepay.refund.enabled')) {
            throw new BusinessException('SePay refunds are disabled');
        }
        $connection = config('sepay.refund.queue-connection');
        $driver = config('queue.connections.'.$connection.'.driver');
        if (! in_array($driver, ['database', 'redis', 'sqs', 'beanstalkd'], true)) {
            throw new BusinessException('Refunds require an asynchronous queue connection');
        }
        if (! Str::isUuid((string) config('sepay.refund.bank-account-id'))) {
            throw new BusinessException('SePay refund bank account UUID is required');
        }
    }

    private function eligibleMetadata(PaymentTransaction $transaction): array
    {
        $data = AppointmentPaymentProcessing::read($transaction);
        if ($data === null || $transaction->getAttribute('process_status') !== PaymentTransactionStatus::PENDING
            || $transaction->paymentRecord->appointment_id === null
            || ! in_array($data['processing']['status'] ?? null,
                [AppointmentPaymentProcessingStatus::PENDING_REFUND->value, AppointmentPaymentProcessingStatus::REFUNDED->value], true)) {
            throw new BusinessException('Only unapplied appointment payments pending refund can be refunded');
        }

        return $data;
    }

    private function response(PaymentTransaction $transaction, array $data): array
    {
        $refund = $data['refund'] ?? null;
        if ($refund !== null) {
            unset($refund['leaseToken'], $refund['leaseExpiresAt']);
        }

        return ['transactionId' => $transaction->transaction_id, 'appointmentId' => $transaction->paymentRecord->appointment_id,
            'processingStatus' => $data['processing']['status'], 'reason' => $data['processing']['reason'], 'refund' => $refund];
    }

    private function findForUpdate(int $id): PaymentTransaction
    {
        return PaymentTransaction::whereKey($id)->lockForUpdate()->first()
            ?? throw new ResourceNotFoundException('Payment transaction not found with ID: '.$id);
    }

    private function saveMetadata(PaymentTransaction $transaction, array $data): void
    {
        $transaction->raw_data = json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        $transaction->save();
    }

    private function future(?string $date): bool
    {
        return $date !== null && Carbon::parse($date)->greaterThan(now());
    }

    private function terminal(array $refund): bool
    {
        return in_array($refund['providerStatus'], ['succeeded', 'failed', 'rejected', 'review_required'], true);
    }

    private function retrySeconds(): int
    {
        return max(10, (int) config('sepay.refund.retry-seconds'));
    }
}
