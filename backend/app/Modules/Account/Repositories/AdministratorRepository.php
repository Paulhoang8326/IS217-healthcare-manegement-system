<?php

namespace App\Modules\Account\Repositories;

use App\Models\Administrator;
use App\Modules\Account\Services\ProfileConstraints;

class AdministratorRepository
{
    public function save(Administrator $entity): Administrator
    {
        ProfileConstraints::assertFullNameFits($entity);
        $entity->save();

        return $entity;
    }
}
