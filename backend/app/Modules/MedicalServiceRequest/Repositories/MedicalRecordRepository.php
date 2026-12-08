<?php

namespace App\Modules\MedicalServiceRequest\Repositories;

use App\Models\MedicalRecord;

class MedicalRecordRepository
{
    public function findById(int $id): ?MedicalRecord
    {
        return MedicalRecord::find($id);
    }

    public function findByIdForUpdate(int $id): ?MedicalRecord
    {
        return MedicalRecord::whereKey($id)->lockForUpdate()->first();
    }
}
