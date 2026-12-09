<?php

use App\Modules\Staff\Controllers\AdministratorController;
use Illuminate\Support\Facades\Route;

Route::prefix('administrators')->controller(AdministratorController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:ADMIN');
    Route::put('/me', 'updateMe');
    Route::get('/', 'getAll');
    Route::get('/{adminId}', 'getById');
    Route::post('/', 'create');
    Route::put('/{adminId}', 'update');
    Route::delete('/{adminId}', 'delete');
});
