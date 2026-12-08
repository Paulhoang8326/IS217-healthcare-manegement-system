<?php

namespace App\Modules\LabTestRequest\Repositories;

use App\Models\MedicalRecord;

class MedicalRecordRepository
{
    public function findByIdForUpdate(int $id): ?MedicalRecord
    {
        return MedicalRecord::whereKey($id)->lockForUpdate()->first();
    }
}
