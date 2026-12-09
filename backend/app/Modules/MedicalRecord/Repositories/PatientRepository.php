<?php

namespace App\Modules\MedicalRecord\Repositories;

use App\Models\Patient;

class PatientRepository
{
    public function findByAccount_Email(?string $email): ?Patient
    {
        return Patient::whereHas('account', fn ($q) => $q->where('email', $email))->first();
    }
}
