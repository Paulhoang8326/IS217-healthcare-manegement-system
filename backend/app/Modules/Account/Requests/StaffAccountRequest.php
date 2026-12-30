<?php

namespace App\Modules\Account\Requests;

class StaffAccountRequest extends AccountRequest
{
    protected function bodyFields(): array
    {
        $fields = parent::bodyFields();
        $fields['fullName'] = ['type' => 'String', 'constraints' => [
            ['name' => 'NotBlank', 'message' => 'Họ tên không được để trống'],
        ]];
        $fields['isActive'] = ['type' => 'Integer', 'constraints' => [
            ['name' => 'Min', 'value' => 0],
            ['name' => 'Max', 'value' => 1],
        ]];

        return $fields;
    }
}
