<?php

namespace App\Modules\Payment\Repositories;

use App\Models\Patient;

class PatientRepository
{
    public function findByAccount_Email(?string $email): ?Patient
    {
        return Patient::whereHas('account', fn ($query) => $query->where('email', $email))->first();
    }
}
