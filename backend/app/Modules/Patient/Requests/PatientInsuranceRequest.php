<?php

namespace App\Modules\Patient\Requests;

use App\Shared\Http\Requests\BaseRequest;

class PatientInsuranceRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'patientId' => ['type' => 'Long', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Patient ID không được để trống'],
            ]],
            'insuranceNum' => ['type' => 'String', 'constraints' => [
                ['name' => 'NotBlank', 'message' => 'Số bảo hiểm không được để trống'],
            ]],
            'coveragePercent' => ['type' => 'BigDecimal', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Tỷ lệ thanh toán không được để trống'],
                ['name' => 'DecimalMin', 'value' => '0', 'message' => 'Tỷ lệ thanh toán phải >= 0'],
                ['name' => 'DecimalMax', 'value' => '100', 'message' => 'Tỷ lệ thanh toán phải <= 100'],
            ]],
            'expiryDate' => ['type' => 'LocalDate', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Ngày hết hạn không được để trống'],
            ]],
            'status' => 'String',
        ];
    }
}
