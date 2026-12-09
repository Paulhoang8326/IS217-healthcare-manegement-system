<?php

use App\Modules\Staff\Controllers\TechnicianController;
use Illuminate\Support\Facades\Route;

Route::prefix('technicians')->controller(TechnicianController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:TECHNICIAN');
    Route::put('/me', 'updateMe');
    Route::get('/', 'getAllTechnicians');
    Route::get('/{id}', 'getTechnicianById');
    Route::post('/', 'createTechnician');
    Route::put('/{id}', 'updateTechnician');
    Route::delete('/{id}', 'deleteTechnician');
});
