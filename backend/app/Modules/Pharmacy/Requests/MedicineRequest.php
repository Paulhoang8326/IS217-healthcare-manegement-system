<?php

namespace App\Modules\Pharmacy\Requests;

use App\Shared\Http\Requests\BaseRequest;

class MedicineRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'medicineName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Medicine name must not be blank'],
                ['name' => 'Size', 'max' => 200, 'message' => 'Medicine name must not exceed 200 characters'],
            ]],
            'activeIngredient' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 200, 'message' => 'Active ingredient must not exceed 200 characters'],
            ]],
            'unit' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Unit must not be blank'],
                ['name' => 'Size', 'max' => 50, 'message' => 'Unit must not exceed 50 characters'],
            ]],
            'description' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 500, 'message' => 'Description must not exceed 500 characters'],
            ]],
            // QUIRK-NEW: sellingPrice has no Bean Validation or DB CHECK constraint, so null and negative values are allowed.
            'sellingPrice' => 'BigDecimal',
        ];
    }
}
