<?php

namespace App\Modules\Rbac\Resources;

use App\Models\Role;

final class RoleResponse
{
    public static function toResponse(Role $entity): array
    {
        return [
            'roleId' => $entity->role_id,
            'roleName' => $entity->role_name,
            'description' => $entity->description,
        ];
    }
}
