<?php

namespace App\Modules\Catalog\Requests;

use App\Shared\Http\Requests\BaseRequest;

class ConsultationFeeRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'feeCode' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Fee code must not be blank'],
                ['name' => 'Size', 'max' => 50, 'message' => 'Fee code must not exceed 50 characters'],
            ]],
            'feeName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Fee name must not be blank'],
                ['name' => 'Size', 'max' => 200, 'message' => 'Fee name must not exceed 200 characters'],
            ]],
            'specialtyId' => ['type' => 'Long', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Specialty id must not be null'],
            ]],
            'price' => ['type' => 'BigDecimal', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Price must not be null'],
                ['name' => 'DecimalMin', 'value' => '0.00', 'inclusive' => true, 'message' => 'Price must be greater than or equal to 0'],
            ]],
        ];
    }
}
