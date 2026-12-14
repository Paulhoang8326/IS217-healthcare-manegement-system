<?php

namespace App\Modules\Pharmacy\Requests;

use App\Shared\Http\Requests\BaseRequest;

class PrescriptionRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'medicalRecordId' => ['type' => 'Long', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Medical record id must not be null'],
            ]],
            'note' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 1000, 'message' => 'Note must not exceed 1000 characters'],
            ]],
            'details' => [
                'type' => 'List',
                'valid' => true,
                'constraints' => [
                    ['name' => 'NotEmpty', 'message' => 'Prescription details must not be empty'],
                ],
                'items' => [
                    'type' => 'Object',
                    'fields' => PrescriptionDetailRequest::fieldDefinitions(),
                ],
            ],
        ];
    }
}
