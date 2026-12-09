<?php

namespace App\Modules\Auth\Repositories;

use App\Models\Role;

class RoleRepository
{
    public function findByRoleName(string $name): ?Role
    {
        return Role::where('role_name', $name)->first();
    }
}
