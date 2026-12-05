<?php

namespace App\Modules\Auth\Requests;

use App\Shared\Http\Requests\BaseRequest;

class GoogleLoginRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return ['idToken' => ['type' => 'String', 'constraints' => [
            ['name' => 'NotBlank', 'message' => 'ID Token không được để trống'],
        ]]];
    }
}
