<?php

use App\Enums\PaymentStatus;
use App\Models\Prescription;
use App\Modules\Pharmacy\Repositories\PrescriptionRepository;
use App\Modules\Pharmacy\Resources\PrescriptionResponse;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('prescription_history', function (Blueprint $table) {
            $table->id('history_id');
            $table->foreignId('prescription_id')->constrained('prescription', 'prescription_id')->cascadeOnDelete();
            $table->foreignId('med_record_id')->constrained('medical_record', 'med_record_id')->cascadeOnDelete();
            $table->dateTime('dispensed_at')->nullable();
            $table->json('snapshot');
        });

        // QUIRK-NEW: Legacy cancellations and dispensing both set is_active to 0.
        // Capture paid rows once, without treating payment as proof of dispensing.
        $repository = new PrescriptionRepository;
        $legacy = Prescription::with(['medicalRecord', 'paymentRecord', 'prescriptionDetails.medicine'])
            ->where('is_active', 0)
            ->whereHas('paymentRecord', fn ($query) => $query->where('payment_status', PaymentStatus::PAID->value))
            ->lazyById(200, 'prescription_id');

        foreach ($legacy as $prescription) {
            $repository->recordHistory(PrescriptionResponse::toResponse($prescription), null);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('prescription_history');
    }
};
