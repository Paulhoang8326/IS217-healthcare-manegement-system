<?php

namespace App\Modules\Account\Repositories;

use App\Models\Technician;
use App\Modules\Account\Services\ProfileConstraints;

class TechnicianRepository
{
    public function findByAccountId(int $id): ?Technician
    {
        return Technician::where('account_id', $id)->first();
    }

    public function save(Technician $entity): Technician
    {
        ProfileConstraints::assertFullNameFits($entity);
        $entity->save();

        return $entity;
    }
}
