<?php

use App\Enums\PaymentTransactionStatus;
use App\Models\PaymentTransaction;
use App\Modules\Appointment\Services\AppointmentService;
use App\Shared\Support\AppointmentPaymentProcessing;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('appointments:retry-sepay', function (AppointmentService $service) {
    $failed = 0;
    // Legacy rows may contain plain text. Only replay our persisted SePay envelope.
    $pending = PaymentTransaction::where('process_status', PaymentTransactionStatus::PENDING->value)
        ->whereNotNull('sepay_transaction_id')
        ->whereRaw("JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(raw_data), raw_data, '{}'), '$.processing.status')) = 'RECEIVED'")
        ->lazyById(50, 'transaction_id');
    foreach ($pending as $transaction) {
        $metadata = AppointmentPaymentProcessing::read($transaction);
        if (! is_array($metadata['payload'] ?? null)
            || (string) ($metadata['payload']['id'] ?? '') !== (string) $transaction->sepay_transaction_id) {
            continue;
        }
        try {
            $service->applyReceivedPayment($transaction);
        } catch (Throwable $exception) {
            report($exception);
            $this->error('Could not reconcile transaction '.$transaction->getKey());
            $failed++;
        }
    }

    return $failed ? 1 : 0;
})->purpose('Retry interrupted SePay appointment confirmations');

Schedule::command('appointments:retry-sepay')->everyMinute()->withoutOverlapping(5);
Schedule::command('appointments:expire-payment-reservations')->everyMinute()->withoutOverlapping();
Schedule::command('payments:dispatch-pending-refunds')->everyMinute()->withoutOverlapping();

if (is_file('/app/render/init-demo.php') && getenv('HMS_RENDER_DEMO') === '1') {
    Schedule::exec('php /app/render/init-demo.php shifts')->hourly()->withoutOverlapping(10);
}
