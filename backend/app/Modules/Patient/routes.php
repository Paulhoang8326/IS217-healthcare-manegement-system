<?php

use App\Modules\Patient\Controllers\PatientController;
use Illuminate\Support\Facades\Route;

Route::prefix('patients')->controller(PatientController::class)->group(function (): void {
    Route::get('/', 'getAll');
    Route::post('/', 'create');
    Route::get('/me', 'getMe');
    Route::put('/me', 'updateMe');
    Route::get('/search', 'search');
    Route::get('/{id}', 'getById');
    Route::put('/{id}', 'update');
    Route::delete('/{id}', 'delete');
});
