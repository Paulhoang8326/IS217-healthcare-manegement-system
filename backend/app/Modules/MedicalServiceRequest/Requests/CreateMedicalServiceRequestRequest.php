<?php

namespace App\Modules\MedicalServiceRequest\Requests;

use App\Shared\Http\Requests\BaseRequest;

class CreateMedicalServiceRequestRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'medRecordId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Medical Record ID is required']]],
            'note' => 'String',
            'medServiceIds' => ['type' => 'List', 'items' => 'Long', 'constraints' => [['name' => 'NotEmpty', 'message' => 'At least one medical service must be selected']]],
        ];
    }
}
