<?php

namespace App\Modules\MedicalRecord\Repositories;

use App\Models\PaymentRecord;

class PaymentRecordRepository
{
    public function findByMedicalRecord_MedicalRecordId(int $medicalRecordId): ?PaymentRecord
    {
        return PaymentRecord::where('med_record_id', $medicalRecordId)->first();
    }

    public function findByMedicalRecordIdForUpdate(int $medicalRecordId): ?PaymentRecord
    {
        return PaymentRecord::where('med_record_id', $medicalRecordId)->lockForUpdate()->first();
    }

    public function save(PaymentRecord $paymentRecord): PaymentRecord
    {
        $paymentRecord->save();

        return $paymentRecord;
    }
}
