<?php

use App\Modules\Appointment\Console\AppointmentPaymentReservationScheduler;
use App\Modules\Payment\Console\DispatchPendingRefunds;
use App\Shared\Exceptions\ExceptionRenderer;
use App\Shared\Http\Middleware\JavaCors;
use App\Shared\Http\Middleware\JwtFilter;
use App\Shared\Http\Middleware\RoleMiddleware;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\HandleCors;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withCommands([AppointmentPaymentReservationScheduler::class, DispatchPendingRefunds::class])
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->replace(HandleCors::class, JavaCors::class);
        $middleware->alias(['auth.jwt' => JwtFilter::class, 'role' => RoleMiddleware::class]);
        $middleware->append(JwtFilter::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->render(new ExceptionRenderer);

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
