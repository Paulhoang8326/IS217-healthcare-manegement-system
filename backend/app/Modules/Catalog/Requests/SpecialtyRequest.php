<?php

namespace App\Modules\Catalog\Requests;

use App\Shared\Http\Requests\BaseRequest;

class SpecialtyRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'specialtyCode' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Specialty code must not be blank'],
                ['name' => 'Size', 'max' => 50, 'message' => 'Specialty code must not exceed 50 characters'],
            ]],
            'specialtyName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Specialty name must not be blank'],
                ['name' => 'Size', 'max' => 200, 'message' => 'Specialty name must not exceed 200 characters'],
            ]],
        ];
    }
}
