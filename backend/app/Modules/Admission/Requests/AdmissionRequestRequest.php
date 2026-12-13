<?php

namespace App\Modules\Admission\Requests;

use App\Shared\Http\Requests\BaseRequest;

class AdmissionRequestRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'patientId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'PatientId không được để trống']]],
            'medRecordId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'MedRecordId không được để trống']]],
            'bedId' => ['type' => 'Long', 'constraints' => [['name' => 'NotNull', 'message' => 'BedId không được để trống']]],
            'admissionDate' => ['type' => 'LocalDate', 'constraints' => [['name' => 'NotNull', 'message' => 'Ngày nhập viện không được để trống']]],
            'dischargeDate' => 'LocalDate',
        ];
    }
}
