<?php

namespace App\Modules\LabTestRequest\Requests;

use App\Shared\Http\Requests\BaseRequest;

class CreateLabTestRequestRequest extends BaseRequest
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
            'labTestIds' => ['type' => 'List', 'items' => 'Long', 'constraints' => [['name' => 'NotEmpty', 'message' => 'At least one Lab Test must be selected']]],
        ];
    }
}
