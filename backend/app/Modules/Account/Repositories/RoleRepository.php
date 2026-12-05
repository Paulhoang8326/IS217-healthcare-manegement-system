<?php

namespace App\Modules\Account\Repositories;

use App\Models\Role;

class RoleRepository
{
    public function findById(int $id): ?Role
    {
        return Role::find($id);
    }
}
