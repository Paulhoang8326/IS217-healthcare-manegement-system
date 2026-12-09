<?php

use App\Modules\Staff\Controllers\PharmacistController;
use Illuminate\Support\Facades\Route;

Route::prefix('pharmacists')->controller(PharmacistController::class)->group(function (): void {
    Route::get('/me', 'getMe')->middleware('role:PHARMACIST');
    Route::put('/me', 'updateMe');
    Route::get('/', 'getAllPharmacists');
    Route::get('/{id}', 'getPharmacistById');
    Route::post('/', 'createPharmacist');
    Route::put('/{id}', 'updatePharmacist');
    Route::delete('/{id}', 'deletePharmacist');
});
