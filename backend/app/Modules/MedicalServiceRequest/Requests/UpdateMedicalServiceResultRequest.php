<?php

namespace App\Modules\MedicalServiceRequest\Requests;

use App\Shared\Http\Requests\BaseRequest;

class UpdateMedicalServiceResultRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'resultData' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Result data cannot be blank']]],
        ];
    }
}
