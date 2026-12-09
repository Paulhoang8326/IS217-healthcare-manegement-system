<?php

namespace App\Modules\Auth\Requests;

use App\Shared\Http\Requests\BaseRequest;

class ResetPasswordRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'newPassword' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Mật khẩu mới không được để trống'],
                ['name' => 'Pattern', 'regexp' => '^(?=.*[A-Z])(?=.*[0-9]).{8,}$', 'message' => 'Mật khẩu không đúng định dạng'],
            ]],
            'confirmNewPassword' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Xác nhận mật khẩu mới không được để trống'],
                ['name' => 'Pattern', 'regexp' => '^(?=.*[A-Z])(?=.*[0-9]).{8,}$', 'message' => 'Mật khẩu không đúng định dạng'],
            ]],
        ];
    }
}
