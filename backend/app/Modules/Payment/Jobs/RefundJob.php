<?php

namespace App\Modules\Payment\Jobs;

use App\Modules\Payment\Services\AppointmentRefundService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class RefundJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public int $timeout = 45;

    public function __construct(public readonly int $transactionId) {}

    public function handle(AppointmentRefundService $service): void
    {
        if ($service->process($this->transactionId)) {
            $this->release(max(10, (int) config('sepay.refund.retry-seconds')));
        }
    }

    public function backoff(): array
    {
        return [10, 30, 60, 120];
    }
}
