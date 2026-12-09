<?php

namespace App\Modules\Facility\Requests;

use App\Shared\Http\Requests\BaseRequest;

class RoomRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'roomCode' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Mã phòng không được để trống'],
                ['name' => 'Size', 'max' => 50, 'message' => 'Mã phòng không được vượt quá 50 ký tự'],
            ]],
            'position' => ['type' => 'String', 'constraints' => [['name' => 'Size', 'max' => 200, 'message' => 'Vị trí không được vượt quá 200 ký tự']]],
            'note' => ['type' => 'String', 'constraints' => [['name' => 'Size', 'max' => 500, 'message' => 'Ghi chú không được vượt quá 500 ký tự']]],
            'roomTypeId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Loại phòng không được để trống']]],
            'branchId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'Chi nhánh không được để trống']]],
            'floor' => ['type' => 'Integer', 'constraints' => [['name' => 'NotNull', 'message' => 'Tầng không được để trống']]],
            'specialtyId' => 'Long',
        ];
    }
}
