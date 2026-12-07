<?php

namespace App\Modules\MedicalRecord\Repositories;

use App\Models\Doctor;

class DoctorRepository
{
    public function findByAccount_AccountId(int $id): ?Doctor
    {
        return Doctor::where('account_id', $id)->first();
    }
}
