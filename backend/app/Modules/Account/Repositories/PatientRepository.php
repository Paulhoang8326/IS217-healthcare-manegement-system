<?php

namespace App\Modules\Account\Repositories;

use App\Models\Patient;

class PatientRepository
{
    public function findByAccountId(int $id): ?Patient
    {
        return Patient::where('account_id', $id)->first();
    }

    public function save(Patient $entity): Patient
    {
        $entity->save();

        return $entity;
    }
}
