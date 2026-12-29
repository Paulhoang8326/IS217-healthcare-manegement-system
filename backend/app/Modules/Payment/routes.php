<?php

use App\Modules\Payment\Controllers\AppointmentRefundController;
use App\Modules\Payment\Controllers\PaymentRecordController;
use Illuminate\Support\Facades\Route;

Route::prefix('payment-records')->controller(PaymentRecordController::class)->group(function (): void {
    Route::get('/', 'getAll');
    Route::get('/sepay/config', 'paymentConfig');
    Route::get('/{id}', 'getById');
    Route::post('/medical-records/{medicalRecordId}/cash', 'recordMedicalRecordCashPayment');
    Route::post('/prescriptions/{prescriptionId}/cash', 'recordPrescriptionCashPayment');
    Route::post('/medical-records/sepay/webhook', 'handleMedicalRecordSepayWebhook');
    Route::post('/prescriptions/sepay/webhook', 'handlePrescriptionSepayWebhook');
});

Route::prefix('payment-records/transactions')->controller(AppointmentRefundController::class)->group(function (): void {
    Route::post('/{transactionId}/refund', 'requestRefund');
    Route::get('/{transactionId}/refund', 'getRefund');
});
