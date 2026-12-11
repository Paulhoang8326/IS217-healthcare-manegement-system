<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\MedicalRecord;

class MedicalRecordRepository
{
    public function findByIdForUpdate(int $medicalRecordId): ?MedicalRecord
    {
        return MedicalRecord::whereKey($medicalRecordId)->lockForUpdate()->first();
    }
}
