<?php

namespace App\Modules\Staff\Resources;

use App\Models\Technician;
use App\Shared\Support\JavaDate;

final class TechnicianResponse
{
    public static function fromModel(Technician $profile): array
    {
        return [
            'technicianId' => $profile->technician_id,
            'accountId' => $profile->account_id,
            'fullName' => $profile->full_name,
            'qualification' => $profile->qualification,
            'specialtyArea' => $profile->specialty_area,
            'licenseNum' => $profile->license_num,
            'identityNum' => $profile->identity_num,
            'gender' => $profile->gender,
            'phone' => $profile->phone,
            'address' => $profile->address,
            'dateOfBirth' => JavaDate::localDate($profile->getAttribute('date_of_birth')),
            'hireDate' => JavaDate::localDate($profile->getAttribute('hire_date')),
            'experience' => $profile->experience,
            'isActive' => $profile->is_active,
        ];
    }
}
