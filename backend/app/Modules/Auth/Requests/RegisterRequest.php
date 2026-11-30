<?php

namespace App\Modules\Auth\Requests;

class RegisterRequest extends AuthRequest
{
    protected function bodyFields(): array
    {
        $fields = parent::bodyFields();
        $fields['password']['constraints'][] = [
            'name' => 'Pattern', 'regexp' => '^(?=.*[A-Z])(?=.*[0-9]).{8,}$',
            'message' => 'Mật khẩu không đúng định dạng',
        ];

        return $fields;
    }
}
