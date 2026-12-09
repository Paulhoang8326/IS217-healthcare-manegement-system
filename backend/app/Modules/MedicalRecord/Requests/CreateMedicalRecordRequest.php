<?php

namespace App\Modules\MedicalRecord\Requests;

use App\Shared\Http\Requests\BaseRequest;

class CreateMedicalRecordRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'initialDiagnosis' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Initial diagnosis must not be blank'],
                ['name' => 'Size', 'max' => 1000, 'message' => 'Initial diagnosis must not exceed 1000 characters'],
            ]],
            'clinicalNotes' => 'String',
            'treatmentPlan' => 'String',
        ];
    }
}
