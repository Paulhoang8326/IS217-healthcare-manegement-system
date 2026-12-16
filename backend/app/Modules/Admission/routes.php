<?php

use App\Modules\Admission\Controllers\AdmissionController;
use Illuminate\Support\Facades\Route;

Route::controller(AdmissionController::class)->group(function (): void {
    Route::get('admission-requests', 'getAll');
    Route::get('admission-requests/{id}', 'getById');
    Route::get('patients/{patientId}/admissions', 'getByPatientId');
    Route::post('admission-requests', 'create');
    Route::put('admission-requests/{id}/status', 'updateStatus');
    Route::get('admission-requests/{admissionId}/records', 'getRecords');
    Route::post('admission-requests/{admissionId}/records', 'createRecord');
    Route::put('admission-records/{id}', 'updateRecord');
});
