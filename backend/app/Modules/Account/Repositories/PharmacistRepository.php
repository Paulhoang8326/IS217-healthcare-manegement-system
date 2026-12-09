<?php

namespace App\Modules\Account\Repositories;

use App\Models\Pharmacist;
use App\Modules\Account\Services\ProfileConstraints;

class PharmacistRepository
{
    public function findByAccountId(int $id): ?Pharmacist
    {
        return Pharmacist::where('account_id', $id)->first();
    }

    public function save(Pharmacist $entity): Pharmacist
    {
        ProfileConstraints::assertFullNameFits($entity);
        $entity->save();

        return $entity;
    }
}
