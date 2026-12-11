<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\Patient;

class PatientRepository
{
    public function findByAccount_Email(?string $email): ?Patient
    {
        if ($email === null) {
            return null;
        }

        return Patient::whereHas('account', fn ($query) => $query->where('email', $email))->first();
    }
}
