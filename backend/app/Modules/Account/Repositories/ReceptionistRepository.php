<?php

namespace App\Modules\Account\Repositories;

use App\Models\Receptionist;
use App\Modules\Account\Services\ProfileConstraints;

class ReceptionistRepository
{
    public function findByAccountId(int $id): ?Receptionist
    {
        return Receptionist::where('account_id', $id)->first();
    }

    public function save(Receptionist $entity): Receptionist
    {
        ProfileConstraints::assertFullNameFits($entity);
        $entity->save();

        return $entity;
    }
}
