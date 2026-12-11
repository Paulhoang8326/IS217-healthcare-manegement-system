<?php

use App\Modules\Scheduling\Controllers\DoctorScheduleController;
use Illuminate\Support\Facades\Route;

Route::prefix('doctor-schedules')->controller(DoctorScheduleController::class)->group(function (): void {
    Route::post('/', 'create');
    Route::post('/import', 'importSchedules');
    Route::get('/', 'getAll');
    Route::get('/{id}', 'getById');
    Route::put('/{id}', 'update');
    Route::delete('/{id}', 'delete');
});
