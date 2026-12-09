<?php

namespace App\Modules\Account\Repositories;

use App\Models\Accountant;
use App\Modules\Account\Services\ProfileConstraints;

class AccountantRepository
{
    public function findByAccountId(int $id): ?Accountant
    {
        return Accountant::where('account_id', $id)->first();
    }

    public function save(Accountant $entity): Accountant
    {
        ProfileConstraints::assertFullNameFits($entity);
        $entity->save();

        return $entity;
    }
}
