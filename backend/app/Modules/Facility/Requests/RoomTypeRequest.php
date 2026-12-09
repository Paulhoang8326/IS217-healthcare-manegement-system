<?php

namespace App\Modules\Facility\Requests;

use App\Shared\Http\Requests\BaseRequest;

class RoomTypeRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'roomTypeName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Tên loại phòng không được để trống'],
                ['name' => 'Size', 'max' => 100, 'message' => 'Tên loại phòng không được vượt quá 100 ký tự'],
            ]],
        ];
    }
}
