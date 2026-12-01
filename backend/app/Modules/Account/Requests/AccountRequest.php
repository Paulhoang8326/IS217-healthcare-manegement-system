<?php

namespace App\Modules\Account\Requests;

use App\Shared\Http\Requests\BaseRequest;

class AccountRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'email' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Email is required'],
                ['name' => 'Email', 'message' => 'Invalid email format'],
            ]],
            'password' => ['type' => 'String', 'constraints' => [
                // Reject line terminators while allowing vertical tab and form feed.
                ['name' => 'Pattern', 'regexp' => '^(?=.*[A-Z])(?=.*[0-9])[^\r\n\x{85}\x{2028}\x{2029}]{8,}$',
                    'message' => 'Password must be at least 8 characters long, containing at least one uppercase letter and one number.'],
            ]],
            'roleId' => ['type' => 'Long', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Role ID is required'],
            ]],
            'fullName' => 'String',
        ];
    }
}
