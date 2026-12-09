<?php

use App\Modules\Pharmacy\Controllers\MedicineController;
use Illuminate\Support\Facades\Route;

// QUIRK-NEW: MedicineController has no @PreAuthorize, so all 5 endpoints allow any valid JWT token.
Route::prefix('medicines')->controller(MedicineController::class)->group(function (): void {
    Route::get('/', 'getAllMedicines');
    Route::get('/{id}', 'getMedicineById');
    Route::post('/', 'createMedicine');
    Route::put('/{id}', 'updateMedicine');
    Route::delete('/{id}', 'deactivateMedicine');
});
