<?php

namespace App\Modules\Payment\Console;

use App\Modules\Payment\Services\AppointmentRefundService;
use Illuminate\Console\Command;

class DispatchPendingRefunds extends Command
{
    protected $signature = 'payments:dispatch-pending-refunds';

    protected $description = 'Recover pending appointment refund jobs without creating new refund keys';

    public function handle(AppointmentRefundService $service): int
    {
        $this->info('Queued '.$service->dispatchDueRefunds().' refund job(s).');

        return self::SUCCESS;
    }
}
