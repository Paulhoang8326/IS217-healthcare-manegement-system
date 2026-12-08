<?php

use App\Modules\MedicalServiceRequest\Controllers\MedicalServiceRequestController;
use App\Modules\MedicalServiceRequest\Controllers\MedicalServiceResultController;
use Illuminate\Support\Facades\Route;

Route::prefix('medical-service-requests')->controller(MedicalServiceRequestController::class)->group(function (): void {
    Route::post('/', 'createRequest');
    Route::get('/', 'getRequests');
    Route::get('/{id}', 'getRequestById');
    Route::put('/{id}/status', 'updateStatus');
    Route::post('/{requestId}/results', 'createResult');
    Route::get('/{requestId}/results', 'getResults');
    Route::post('/{requestId}/upload-pdf', 'uploadPdf');
    Route::get('/{requestId}/download-pdf', 'downloadPdf');
});

Route::put('medical-service-results/{id}', [MedicalServiceResultController::class, 'updateResult']);
