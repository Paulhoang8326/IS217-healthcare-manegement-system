<?php

use App\Modules\Staff\Controllers\ReceptionistController;
use Illuminate\Support\Facades\Route;

Route::prefix('receptionists')->controller(ReceptionistController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:RECEPTIONIST');
    Route::put('/me', 'updateMe')->middleware('role:RECEPTIONIST');
    Route::get('/', 'getAllReceptionists')->middleware('role:ADMIN');
    Route::get('/{id}', 'getReceptionistById')->middleware('role:ADMIN');
    Route::post('/', 'createReceptionist')->middleware('role:ADMIN');
    Route::put('/{id}', 'updateReceptionist')->middleware('role:ADMIN');
    Route::delete('/{id}', 'deleteReceptionist')->middleware('role:ADMIN');
});
