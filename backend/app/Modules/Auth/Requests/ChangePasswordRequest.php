<?php

namespace App\Modules\Auth\Requests;

use App\Shared\Http\Requests\BaseRequest;

class ChangePasswordRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'oldPassword' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Old password is required']]],
            'newPassword' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'New password is required']]],
            'confirmNewPassword' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Confirm new password is required']]],
        ];
    }
}
