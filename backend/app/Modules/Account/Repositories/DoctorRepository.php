<?php

namespace App\Modules\Account\Repositories;

use App\Models\Doctor;
use App\Modules\Account\Services\ProfileConstraints;

class DoctorRepository
{
    public function findByAccountId(int $id): ?Doctor
    {
        return Doctor::where('account_id', $id)->first();
    }

    public function save(Doctor $entity): Doctor
    {
        ProfileConstraints::assertFullNameFits($entity);
        $entity->save();

        return $entity;
    }
}
