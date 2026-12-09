<?php

use App\Modules\Staff\Controllers\TechnicianController;
use Illuminate\Support\Facades\Route;

Route::prefix('technicians')->controller(TechnicianController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:TECHNICIAN');
    Route::put('/me', 'updateMe')->middleware('role:TECHNICIAN');
    Route::get('/', 'getAllTechnicians')->middleware('role:ADMIN');
    Route::get('/{id}', 'getTechnicianById')->middleware('role:ADMIN');
    Route::post('/', 'createTechnician')->middleware('role:ADMIN');
    Route::put('/{id}', 'updateTechnician')->middleware('role:ADMIN');
    Route::delete('/{id}', 'deleteTechnician')->middleware('role:ADMIN');
});
