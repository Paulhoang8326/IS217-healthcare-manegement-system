<?php

use App\Modules\Account\Controllers\AccountController;
use Illuminate\Support\Facades\Route;

Route::prefix('accounts')->controller(AccountController::class)->group(function (): void {
    Route::get('/me', 'getMe');
    Route::get('/staff', 'getStaff')->middleware('role:ADMIN');
    Route::put('/staff/{id}', 'updateStaff')->middleware('role:ADMIN');
    Route::get('/', 'getAll')->middleware('role:ADMIN,RECEPTIONIST');
    Route::get('/{id}', 'getById')->middleware('role:ADMIN');
    Route::post('/', 'create')->middleware('role:ADMIN');
    Route::put('/{id}', 'update')->middleware('role:ADMIN');
    Route::delete('/{id}', 'delete')->middleware('role:ADMIN');
});
