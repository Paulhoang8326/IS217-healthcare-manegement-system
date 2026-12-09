<?php

namespace App\Modules\LabTestRequest\Requests;

use App\Shared\Http\Requests\BaseRequest;

class UpdateLabTestResultRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'resultData' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Result data is required']]],
        ];
    }
}
