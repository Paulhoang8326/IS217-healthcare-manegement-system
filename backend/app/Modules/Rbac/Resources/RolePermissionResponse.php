<?php

namespace App\Modules\Rbac\Resources;

use App\Models\RolePermission;

final class RolePermissionResponse
{
    public static function toResponse(RolePermission $entity): array
    {
        return [
            'roleId' => $entity->role_id,
            'roleName' => $entity->role?->role_name,
            'permissionId' => $entity->permission_id,
            'permissionName' => $entity->permission?->permission_name,
        ];
    }
}
