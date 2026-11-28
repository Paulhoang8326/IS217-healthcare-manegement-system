<?php

namespace App\Modules\Rbac\Requests;

use App\Shared\Http\Requests\BaseRequest;

class AccountPermissionRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'accountId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Account ID is required']]],
            'permissionId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Permission ID is required']]],
        ];
    }
}
