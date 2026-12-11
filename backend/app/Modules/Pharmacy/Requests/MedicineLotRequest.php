<?php

namespace App\Modules\Pharmacy\Requests;

use App\Shared\Http\Requests\BaseRequest;

class MedicineLotRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'medicineId' => ['type' => 'Long', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Medicine id must not be null'],
            ]],
            'lotNumber' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Lot number must not be blank'],
                ['name' => 'Size', 'max' => 100, 'message' => 'Lot number must not exceed 100 characters'],
            ]],
            'manufacturingDate' => 'LocalDate',
            'expiryDate' => ['type' => 'LocalDate', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Expiry date must not be null'],
            ]],
            'quantity' => ['type' => 'Integer', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Quantity must not be null'],
                ['name' => 'Min', 'value' => 0, 'message' => 'Quantity must be greater than or equal to 0'],
            ]],
            'importPrice' => ['type' => 'BigDecimal', 'constraints' => [
                ['name' => 'DecimalMin', 'value' => '0.00', 'message' => 'Import price must be greater than or equal to 0'],
            ]],
            'importDate' => 'LocalDate',
        ];
    }
}
