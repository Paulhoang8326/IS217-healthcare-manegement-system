<?php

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
