<?php

use App\Modules\LabTestRequest\Controllers\LabTestRequestController;
use App\Modules\LabTestRequest\Controllers\LabTestResultController;
use Illuminate\Support\Facades\Route;

Route::prefix('lab-test-requests')->controller(LabTestRequestController::class)->group(function (): void {
    Route::post('/', 'createRequest');
    Route::get('/', 'getRequests');
    Route::get('/{id}', 'getRequestById');
    Route::put('/{id}/status', 'updateStatus');
    Route::get('/medical-record/{medRecordId}', 'getRequestsByMedRecord');
    Route::post('/{requestId}/results', 'createResult');
    Route::get('/{requestId}/results', 'getResults');
    Route::post('/{requestId}/upload-pdf', 'uploadPdf');
    Route::get('/{requestId}/download-pdf', 'downloadPdf');
});

Route::put('lab-test-results/{id}', [LabTestResultController::class, 'updateResult']);
