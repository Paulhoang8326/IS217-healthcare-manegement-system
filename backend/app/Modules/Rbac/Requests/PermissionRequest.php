<?php

namespace App\Modules\Rbac\Requests;

use App\Shared\Http\Requests\BaseRequest;

class PermissionRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'permissionName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Permission name is required'],
                ['name' => 'Size', 'max' => 100],
            ]],
            'detail' => 'String',
        ];
    }
}
