<?php

use App\Modules\MedicalRecord\Controllers\MedicalRecordController;
use Illuminate\Support\Facades\Route;

Route::prefix('medical-records')->controller(MedicalRecordController::class)->group(function (): void {
    Route::post('/from-appointment/{appointmentId}', 'createFromAppointment')->middleware('role:DOCTOR');
    Route::get('/', 'getAll')->middleware('role:DOCTOR,ADMIN,RECEPTIONIST,PATIENT,PHARMACIST,TECHNICIAN');
    Route::get('/{id}', 'getById')->middleware('role:DOCTOR,ADMIN,RECEPTIONIST,PATIENT,PHARMACIST,TECHNICIAN');
    Route::put('/{id}', 'update')->middleware('role:DOCTOR');
    Route::post('/{id}/complete', 'complete')->middleware('role:DOCTOR');
    Route::post('/{id}/lock', 'lock')->middleware('role:DOCTOR');
});
