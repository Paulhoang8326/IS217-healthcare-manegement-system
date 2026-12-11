<?php

use App\Modules\Staff\Controllers\DoctorController;
use Illuminate\Support\Facades\Route;

Route::prefix('doctors')->controller(DoctorController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:hasAuthority,ROLE_DOCTOR');
    Route::put('/me', 'updateMe');
    Route::get('/', 'getAll');
    Route::get('/{doctorId}', 'getById');
    Route::post('/', 'create');
    Route::put('/{doctorId}', 'update');
    Route::delete('/{doctorId}', 'delete');
});
