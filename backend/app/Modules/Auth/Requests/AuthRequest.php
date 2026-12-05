<?php

namespace App\Modules\Auth\Requests;

use App\Shared\Http\Requests\BaseRequest;

class AuthRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'email' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Email không được để trống'],
                ['name' => 'Email', 'message' => 'Email không hợp lệ'],
            ]],
            'password' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Mật khẩu không được để trống'],
            ]],
        ];
    }
}
