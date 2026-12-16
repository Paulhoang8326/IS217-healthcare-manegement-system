<?php

namespace App\Modules\Staff\Requests;

use App\Shared\Http\Requests\BaseRequest;

class DoctorRequest extends BaseRequest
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
            'licenseNum' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Số giấy phép hành nghề không được để trống'],
            ]],
            'identityNum' => 'String',
            'qualification' => 'String',
            'specialization' => 'String',
            'specialtyId' => 'Long',
            'gender' => ['type' => 'String', 'constraints' => [
                ['name' => 'Pattern', 'regexp' => '(?i)MALE|FEMALE|OTHER', 'message' => 'Giới tính chỉ được là MALE, FEMALE hoặc OTHER'],
            ]],
            'phone' => 'String',
            'address' => 'String',
            'dateOfBirth' => ['type' => 'LocalDate', 'constraints' => [
                ['name' => 'PastOrPresent', 'message' => 'Ngày sinh không được lớn hơn hiện tại'],
            ]],
            'hireDate' => ['type' => 'LocalDate', 'constraints' => [
                ['name' => 'PastOrPresent', 'message' => 'Ngày vào làm không được lớn hơn hiện tại'],
            ]],
            'experience' => 'String',
        ];
    }
}
