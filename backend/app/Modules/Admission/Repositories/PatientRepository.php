<?php

namespace App\Modules\Admission\Repositories;

use App\Models\Patient;

class PatientRepository
{
    public function existsById(int $id): bool
    {
        return Patient::query()->whereKey($id)->exists();
    }

    public function findById(int $id): ?Patient
    {
        return Patient::find($id);
    }
}
