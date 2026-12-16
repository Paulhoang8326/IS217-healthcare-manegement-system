<?php

use App\Modules\Pharmacy\Controllers\MedicineController;
use App\Modules\Pharmacy\Controllers\MedicineLotController;
use App\Modules\Pharmacy\Controllers\PrescriptionController;
use Illuminate\Support\Facades\Route;

// QUIRK-NEW: MedicineController has no @PreAuthorize, so all 5 endpoints allow any valid JWT token.
Route::prefix('medicines')->controller(MedicineController::class)->group(function (): void {
    Route::get('/', 'getAllMedicines');
    Route::get('/{id}', 'getMedicineById');
    Route::post('/', 'createMedicine');
    Route::put('/{id}', 'updateMedicine');
    Route::delete('/{id}', 'deactivateMedicine');
});

// QUIRK-NEW: MedicineLotController has no @PreAuthorize, so all 5 endpoints allow any valid JWT token.
Route::prefix('medicine-lots')->controller(MedicineLotController::class)->group(function (): void {
    Route::get('/', 'getAllMedicineLots');
    Route::get('/{id}', 'getMedicineLotById');
    Route::post('/', 'createMedicineLot');
    Route::put('/{id}', 'updateMedicineLot');
    Route::delete('/{id}', 'deactivateMedicineLot');
});

Route::prefix('prescriptions')->controller(PrescriptionController::class)->group(function (): void {
    Route::get('/', 'getAllPrescriptions')
        ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_DOCTOR,ROLE_PHARMACIST,ROLE_PATIENT');
    Route::get('/medical-record/{medicalRecordId}', 'getPrescriptionByMedicalRecordId')
        ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_DOCTOR,ROLE_PHARMACIST,ROLE_PATIENT');
    Route::get('/{id}', 'getPrescriptionById')
        ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_DOCTOR,ROLE_PHARMACIST,ROLE_PATIENT');
    Route::post('/', 'createPrescription')
        ->middleware('role:hasAuthority,ROLE_DOCTOR');
    Route::put('/{id}', 'updatePrescription')
        ->middleware('role:hasAuthority,ROLE_DOCTOR');
    Route::post('/{id}/dispense', 'dispensePrescription')
        ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_PHARMACIST');
    Route::delete('/{id}', 'deactivatePrescription')
        ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_DOCTOR');
});
