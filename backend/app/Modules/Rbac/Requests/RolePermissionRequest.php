<?php

namespace App\Modules\Rbac\Requests;

use App\Shared\Http\Requests\BaseRequest;

class RolePermissionRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'roleId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Role ID is required']]],
            'permissionId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Permission ID is required']]],
        ];
    }
}
