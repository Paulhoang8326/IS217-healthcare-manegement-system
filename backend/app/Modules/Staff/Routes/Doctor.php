<?php

use App\Modules\Staff\Controllers\DoctorController;
use Illuminate\Support\Facades\Route;

Route::prefix('doctors')->controller(DoctorController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:DOCTOR');
    Route::put('/me', 'updateMe')->middleware('role:DOCTOR');
    Route::get('/', 'getAll')->middleware('role:ADMIN,RECEPTIONIST');
    Route::get('/{doctorId}', 'getById')->middleware('role:ADMIN,RECEPTIONIST');
    Route::post('/', 'create')->middleware('role:ADMIN');
    Route::put('/{doctorId}', 'update')->middleware('role:ADMIN');
    Route::delete('/{doctorId}', 'delete')->middleware('role:ADMIN');
});
