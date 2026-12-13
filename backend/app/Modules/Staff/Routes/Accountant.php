<?php

use App\Modules\Staff\Controllers\AccountantController;
use Illuminate\Support\Facades\Route;

Route::prefix('accountants')->controller(AccountantController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:ACCOUNTANT');
    Route::put('/me', 'updateMe');
    Route::get('/', 'getAllAccountants');
    Route::get('/{id}', 'getAccountantById');
    Route::put('/{id}', 'updateAccountant');
    Route::delete('/{id}', 'deleteAccountant');
});
