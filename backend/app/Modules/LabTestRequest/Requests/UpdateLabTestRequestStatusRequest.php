<?php

namespace App\Modules\LabTestRequest\Requests;

use App\Enums\LabTestRequestStatus;
use App\Shared\Http\Requests\BaseRequest;

class UpdateLabTestRequestStatusRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'status' => ['type' => 'Enum', 'values' => array_column(LabTestRequestStatus::cases(), 'value'),
                'constraints' => [['name' => 'NotNull', 'message' => 'Status is required']]],
        ];
    }
}
