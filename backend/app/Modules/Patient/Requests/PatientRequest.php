<?php

namespace App\Modules\Patient\Requests;

use App\Shared\Http\Requests\BaseRequest;

class PatientRequest extends BaseRequest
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
            'gender' => ['type' => 'String', 'constraints' => [
                ['name' => 'Pattern', 'regexp' => '(?i)MALE|FEMALE|OTHER', 'message' => 'Giới tính chỉ được là MALE, FEMALE hoặc OTHER'],
            ]],
            'dateOfBirth' => ['type' => 'LocalDate', 'constraints' => [
                ['name' => 'PastOrPresent', 'message' => 'Ngày sinh không được lớn hơn hiện tại'],
            ]],
            'phone' => 'String',
            'address' => 'String',
            'identityNum' => 'String',
            'medicalHistory' => 'String',
            'allergy' => 'String',
        ];
    }
}
