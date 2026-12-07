<?php

namespace App\Modules\MedicalRecord\Requests;

use App\Enums\MedicalRecordConclusionType;
use App\Shared\Http\Requests\BaseRequest;

class UpdateMedicalRecordRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'version' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Version must not be null']]],
            'initialDiagnosis' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 1000, 'message' => 'Initial diagnosis must not exceed 1000 characters'],
            ]],
            'clinicalConclusion' => 'String',
            'conclusionType' => ['type' => 'Enum', 'values' => array_column(MedicalRecordConclusionType::cases(), 'value')],
            'clinicalNotes' => 'String',
            'treatmentPlan' => 'String',
        ];
    }
}
