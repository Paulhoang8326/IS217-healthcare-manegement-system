<?php

use App\Modules\Catalog\Controllers\ConsultationFeeController;
use App\Modules\Catalog\Controllers\LabTestController;
use App\Modules\Catalog\Controllers\MedicalServiceController;
use App\Modules\Catalog\Controllers\SpecialtyController;
use Illuminate\Support\Facades\Route;

Route::prefix('specialties')->controller(SpecialtyController::class)->group(function (): void {
    Route::post('/', 'create')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::get('/', 'getAll')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_DOCTOR');
    Route::get('/{id}', 'getById')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_DOCTOR');
    Route::put('/{id}', 'update')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::patch('/{id}/deactivate', 'deactivate')->middleware('role:hasAuthority,ROLE_ADMIN');
});

Route::prefix('lab-tests')->controller(LabTestController::class)->group(function (): void {
    Route::get('/', 'getAllLabTests')->middleware('role:hasAnyRole,ADMIN,DOCTOR,RECEPTIONIST,TECHNICIAN');
    Route::get('/{id}', 'getLabTestById')->middleware('role:hasAnyRole,ADMIN,DOCTOR,RECEPTIONIST,TECHNICIAN');
    Route::post('/', 'createLabTest')->middleware('role:hasAnyRole,ADMIN,TECHNICIAN');
    Route::put('/{id}', 'updateLabTest')->middleware('role:hasAnyRole,ADMIN,TECHNICIAN');
    Route::patch('/{id}/deactivate', 'deactivateLabTest')->middleware('role:hasAnyRole,ADMIN,TECHNICIAN');
});

Route::prefix('medical-services')->controller(MedicalServiceController::class)->group(function (): void {
    Route::get('/', 'getAllMedicalServices')->middleware('role:hasAnyRole,ADMIN,DOCTOR,RECEPTIONIST,TECHNICIAN');
    Route::get('/{id}', 'getMedicalServiceById')->middleware('role:hasAnyRole,ADMIN,DOCTOR,RECEPTIONIST,TECHNICIAN');
    Route::post('/', 'createMedicalService')->middleware('role:hasAnyRole,ADMIN,TECHNICIAN');
    Route::put('/{id}', 'updateMedicalService')->middleware('role:hasAnyRole,ADMIN,TECHNICIAN');
    Route::patch('/{id}/deactivate', 'deactivateMedicalService')->middleware('role:hasAnyRole,ADMIN,TECHNICIAN');
});

Route::prefix('consultation-fees')->controller(ConsultationFeeController::class)->group(function (): void {
    Route::post('/', 'create')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_TECHNICIAN');
    // QUIRK-NEW: GET consultation-fees allows PATIENT but excludes TECHNICIAN, even though TECHNICIAN is allowed on POST/PUT/PATCH.
    Route::get('/', 'getAll')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_DOCTOR,ROLE_PATIENT');
    Route::get('/{id}', 'getById')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_DOCTOR,ROLE_PATIENT');
    Route::put('/{id}', 'update')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_TECHNICIAN');
    Route::patch('/{id}/deactivate', 'deactivate')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_TECHNICIAN');
});
