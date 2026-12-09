<?php

use App\Modules\Staff\Controllers\PharmacistController;
use Illuminate\Support\Facades\Route;

Route::prefix('pharmacists')->controller(PharmacistController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:PHARMACIST');
    Route::put('/me', 'updateMe')->middleware('role:PHARMACIST');
    Route::get('/', 'getAllPharmacists')->middleware('role:ADMIN');
    Route::get('/{id}', 'getPharmacistById')->middleware('role:ADMIN');
    Route::post('/', 'createPharmacist')->middleware('role:ADMIN');
    Route::put('/{id}', 'updatePharmacist')->middleware('role:ADMIN');
    Route::delete('/{id}', 'deletePharmacist')->middleware('role:ADMIN');
});
