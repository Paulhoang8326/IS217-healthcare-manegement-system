<?php

namespace App\Modules\Admission\Requests;

use App\Enums\AdmissionStatus;
use App\Shared\Http\Requests\BaseRequest;

class AdmissionStatusUpdateRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'status' => [
                'type' => 'Enum',
                'values' => array_column(AdmissionStatus::cases(), 'value'),
                'constraints' => [['name' => 'NotNull', 'message' => 'Status không được để trống']],
            ],
            'dischargeDate' => 'LocalDate',
        ];
    }
}
