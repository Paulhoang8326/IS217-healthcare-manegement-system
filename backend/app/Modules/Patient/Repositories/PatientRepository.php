<?php

namespace App\Modules\Patient\Repositories;

use App\Models\Patient;

class PatientRepository
{
    public function findById(int $patientId): ?Patient
    {
        return Patient::find($patientId);
    }

    public function existsById(int $patientId): bool
    {
        return Patient::query()->whereKey($patientId)->exists();
    }
}
