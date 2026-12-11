<?php

namespace App\Modules\Patient;

use App\Modules\Patient\Middleware\PatientInsuranceJavaResponse;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Support\ServiceProvider;

final class PatientServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        /** @var \Illuminate\Foundation\Http\Kernel $kernel */
        $kernel = $this->app->make(Kernel::class);
        $kernel->prependMiddleware(PatientInsuranceJavaResponse::class);
    }
}
