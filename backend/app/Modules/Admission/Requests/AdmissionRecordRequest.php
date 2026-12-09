<?php

namespace App\Modules\Admission\Requests;

use App\Shared\Http\Requests\BaseRequest;

class AdmissionRecordRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'bloodPressure' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Huyết áp không được để trống']]],
            'heartRate' => ['type' => 'Integer', 'constraints' => [['name' => 'NotNull', 'message' => 'Nhịp tim không được để trống']]],
            'temperature' => ['type' => 'Double', 'constraints' => [['name' => 'NotNull', 'message' => 'Nhiệt độ không được để trống']]],
        ];
    }
}
