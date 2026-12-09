<?php

use App\Modules\Staff\Controllers\AccountantController;
use Illuminate\Support\Facades\Route;

Route::prefix('accountants')->controller(AccountantController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:ACCOUNTANT');
    Route::put('/me', 'updateMe')->middleware('role:ACCOUNTANT');
    Route::get('/', 'getAllAccountants')->middleware('role:ADMIN');
    Route::get('/{id}', 'getAccountantById')->middleware('role:ADMIN');
    Route::put('/{id}', 'updateAccountant')->middleware('role:ADMIN');
    Route::delete('/{id}', 'deleteAccountant')->middleware('role:ADMIN');
});
