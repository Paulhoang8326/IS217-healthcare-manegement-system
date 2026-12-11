<?php

namespace App\Modules\Rbac\Resources;

use App\Models\AccountPermission;

final class AccountPermissionResponse
{
    public static function toResponse(AccountPermission $entity): array
    {
        // AccountPermissionMapper reads both ids from the related entities, not from the embedded id.
        return [
            'accountId' => $entity->account?->account_id,
            'email' => $entity->account?->email,
            'permissionId' => $entity->permission?->permission_id,
            'permissionName' => $entity->permission?->permission_name,
        ];
    }
}
