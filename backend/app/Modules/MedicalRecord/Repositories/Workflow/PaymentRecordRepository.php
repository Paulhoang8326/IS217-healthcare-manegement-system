<?php

namespace App\Modules\MedicalRecord\Repositories\Workflow;

use App\Models\PaymentRecord;

class PaymentRecordRepository
{
    public function findByMedicalRecord_MedicalRecordId(int $medicalRecordId): ?PaymentRecord
    {
        return PaymentRecord::where('med_record_id', $medicalRecordId)->first();
    }
}
