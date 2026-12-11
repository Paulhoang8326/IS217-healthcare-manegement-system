<?php

namespace App\Modules\Rbac\Requests;

use App\Shared\Http\Requests\BaseRequest;

class RoleRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'roleName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Role name is required'],
                ['name' => 'Size', 'max' => 100],
            ]],
            'description' => 'String',
        ];
    }
}
