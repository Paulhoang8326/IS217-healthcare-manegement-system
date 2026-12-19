<?php

namespace App\Modules\Payment\Requests;

use App\Shared\Http\Requests\BaseRequest;

class RequestAppointmentRefundRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return ['note' => ['type' => 'String', 'constraints' => [
            ['name' => 'Size', 'max' => 500, 'message' => 'Note must not exceed 500 characters'],
        ]]];
    }
}
