<?php

namespace App\Modules\Rbac\Resources;

use App\Models\Permission;

final class PermissionResponse
{
    public static function toResponse(Permission $entity): array
    {
        return [
            'permissionId' => $entity->permission_id,
            'permissionName' => $entity->permission_name,
            'detail' => $entity->detail,
        ];
    }
}
