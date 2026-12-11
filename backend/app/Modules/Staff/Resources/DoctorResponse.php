<?php

namespace App\Modules\Staff\Resources;

use App\Models\Doctor;
use App\Shared\Support\JavaDate;

final class DoctorResponse
{
    public static function fromModel(Doctor $profile): array
    {
        return [
            'doctorId' => $profile->doctor_id,
            'accountId' => $profile->account?->account_id,
            'email' => $profile->account?->email,
            'fullName' => $profile->full_name,
            'qualification' => $profile->qualification,
            'specialization' => $profile->specialty === null ? $profile->specialization : $profile->specialty->specialty_name,
            'specialtyId' => $profile->specialty?->specialty_id,
            'specialtyCode' => $profile->specialty?->specialty_code,
            'specialtyName' => $profile->specialty?->specialty_name,
            'licenseNum' => $profile->license_num,
            'identityNum' => $profile->identity_num,
            'gender' => $profile->gender,
            'phone' => $profile->phone,
            'address' => $profile->address,
            'dateOfBirth' => JavaDate::localDate($profile->getAttribute('date_of_birth')),
            'hireDate' => JavaDate::localDate($profile->getAttribute('hire_date')),
            'experience' => $profile->experience,
            'active' => $profile->isActive(),
        ];
    }
}
