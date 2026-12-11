<?php

namespace App\Modules\Patient\Resources;

use App\Models\Patient;
use App\Shared\Support\JavaDate;

final class PatientResponse
{
    public static function fromModel(Patient $patient): array
    {
        return [
            'patientId' => $patient->patient_id,
            'accountId' => $patient->account?->account_id,
            'email' => $patient->account?->email,
            'fullName' => $patient->full_name,
            'gender' => $patient->gender,
            'dateOfBirth' => JavaDate::localDate($patient->getAttribute('date_of_birth')),
            'phone' => $patient->phone,
            'address' => $patient->address,
            'identityNum' => $patient->identity_num,
            'medicalHistory' => $patient->medical_history,
            'allergy' => $patient->allergy,
            'isActive' => $patient->is_active,
        ];
    }
}
