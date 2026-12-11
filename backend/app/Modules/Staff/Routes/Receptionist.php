<?php

use App\Modules\Staff\Controllers\ReceptionistController;
use Illuminate\Support\Facades\Route;

Route::prefix('receptionists')->controller(ReceptionistController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:RECEPTIONIST');
    Route::put('/me', 'updateMe');
    Route::get('/', 'getAllReceptionists');
    Route::get('/{id}', 'getReceptionistById');
    Route::post('/', 'createReceptionist');
    Route::put('/{id}', 'updateReceptionist');
    Route::delete('/{id}', 'deleteReceptionist');
});
