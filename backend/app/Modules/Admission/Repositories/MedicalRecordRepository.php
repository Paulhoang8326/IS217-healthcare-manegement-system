<?php

namespace App\Modules\Admission\Repositories;

use App\Models\MedicalRecord;

class MedicalRecordRepository
{
    public function findById(int $id): ?MedicalRecord
    {
        return MedicalRecord::find($id);
    }
}
