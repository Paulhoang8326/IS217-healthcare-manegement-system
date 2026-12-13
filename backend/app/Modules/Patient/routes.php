<?php

use App\Modules\Patient\Controllers\PatientController;
use App\Modules\Patient\Controllers\PatientInsuranceController;
use Illuminate\Support\Facades\Route;

Route::post('patient-insurances', [PatientInsuranceController::class, 'create'])
    ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST');

Route::put('patient-insurances/{id}', [PatientInsuranceController::class, 'update'])
    ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST');

Route::delete('patient-insurances/{id}', [PatientInsuranceController::class, 'delete'])
    ->middleware('role:hasAuthority,ROLE_ADMIN');

Route::get('patient-insurances/patient/{patientId}', [PatientInsuranceController::class, 'getByPatientId'])
    ->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_ACCOUNTANT');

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
