<?php

use App\Modules\Staff\Controllers\AdministratorController;
use Illuminate\Support\Facades\Route;

Route::prefix('administrators')->controller(AdministratorController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:ADMIN');
    Route::put('/me', 'updateMe')->middleware('role:ADMIN');
    Route::get('/', 'getAll')->middleware('role:ADMIN');
    Route::get('/{adminId}', 'getById')->middleware('role:ADMIN');
    Route::post('/', 'create')->middleware('role:ADMIN');
    Route::put('/{adminId}', 'update')->middleware('role:ADMIN');
    Route::delete('/{adminId}', 'delete')->middleware('role:ADMIN');
});
