<?php

namespace App\Modules\Staff\Requests;

use App\Shared\Http\Requests\BaseRequest;

class PharmacistRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'accountId' => 'Long',
            'fullName' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Họ tên không được để trống'],
            ]],
            'qualification' => 'String',
            'licenseNum' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Số chứng chỉ hành nghề không được để trống'],
            ]],
            'identityNum' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Số CCCD không được để trống'],
            ]],
            'gender' => ['type' => 'String', 'constraints' => [
                ['name' => 'Pattern', 'regexp' => '(?i)MALE|FEMALE|OTHER', 'message' => 'Giới tính không hợp lệ'],
            ]],
            'phone' => 'String',
            'address' => 'String',
            'dateOfBirth' => ['type' => 'LocalDate', 'constraints' => [
                ['name' => 'Past', 'message' => 'Ngày sinh phải trong quá khứ'],
            ]],
            'hireDate' => 'LocalDate',
            'experience' => ['type' => 'Integer', 'constraints' => [
                ['name' => 'Min', 'value' => 0, 'message' => 'Kinh nghiệm không được âm'],
            ]],
        ];
    }
}
