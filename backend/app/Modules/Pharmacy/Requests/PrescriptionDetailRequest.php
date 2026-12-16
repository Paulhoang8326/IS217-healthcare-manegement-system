<?php

namespace App\Modules\Pharmacy\Requests;

use App\Shared\Http\Requests\BaseRequest;

class PrescriptionDetailRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public static function fieldDefinitions(): array
    {
        return [
            'medicineId' => ['type' => 'Long', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Medicine id must not be null'],
            ]],
            'dosage' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Dosage must not be blank'],
                ['name' => 'Size', 'max' => 100, 'message' => 'Dosage must not exceed 100 characters'],
            ]],
            'frequency' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Frequency must not be blank'],
                ['name' => 'Size', 'max' => 100, 'message' => 'Frequency must not exceed 100 characters'],
            ]],
            'duration' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Duration must not be blank'],
                ['name' => 'Size', 'max' => 100, 'message' => 'Duration must not exceed 100 characters'],
            ]],
            'quantity' => ['type' => 'Integer', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Quantity must not be null'],
                ['name' => 'Min', 'value' => 1, 'message' => 'Quantity must be greater than or equal to 1'],
            ]],
            'instruction' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 500, 'message' => 'Instruction must not exceed 500 characters'],
            ]],
        ];
    }

    protected function bodyFields(): array
    {
        return self::fieldDefinitions();
    }
}
