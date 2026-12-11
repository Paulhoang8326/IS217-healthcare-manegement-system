<?php

namespace App\Modules\Catalog\Requests;

use App\Shared\Http\Requests\BaseRequest;

class MedicalServiceRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'medicalServiceName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Medical service name must not be blank'],
                ['name' => 'Size', 'max' => 200, 'message' => 'Medical service name must not exceed 200 characters'],
            ]],
            'price' => ['type' => 'BigDecimal', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Price must not be null'],
                ['name' => 'DecimalMin', 'value' => '0.00', 'message' => 'Price must be greater than or equal to 0'],
            ]],
        ];
    }
}
