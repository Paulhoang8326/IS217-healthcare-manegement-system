<?php

namespace App\Modules\MedicalServiceRequest\Requests;

use App\Enums\MedicalServiceRequestStatus;
use App\Shared\Http\Requests\BaseRequest;

class UpdateMedicalServiceRequestStatusRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'status' => ['type' => 'Enum', 'values' => array_column(MedicalServiceRequestStatus::cases(), 'value'),
                'constraints' => [['name' => 'NotNull', 'message' => 'Status is required']]],
        ];
    }
}
