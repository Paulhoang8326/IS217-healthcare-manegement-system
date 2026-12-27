<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('appointments:expire-payment-reservations')->everyMinute()->withoutOverlapping();
Schedule::command('payments:dispatch-pending-refunds')->everyMinute()->withoutOverlapping();

if (is_file('/app/render/init-demo.php') && getenv('HMS_RENDER_DEMO') === '1') {
    Schedule::exec('php /app/render/init-demo.php shifts')->hourly()->withoutOverlapping(10);
}
