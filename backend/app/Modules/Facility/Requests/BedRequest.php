<?php

namespace App\Modules\Facility\Requests;

use App\Shared\Http\Requests\BaseRequest;

class BedRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'price' => ['type' => 'BigDecimal', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Giá không được để trống'],
                ['name' => 'DecimalMin', 'value' => '0', 'message' => 'Giá trị tối thiểu là 0'],
            ]],
            'status' => 'String',
        ];
    }
}
