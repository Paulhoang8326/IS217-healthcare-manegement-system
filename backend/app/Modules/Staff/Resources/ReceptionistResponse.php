<?php

namespace App\Modules\Staff\Resources;

use App\Models\Receptionist;
use App\Shared\Support\JavaDate;

final class ReceptionistResponse
{
    public static function fromModel(Receptionist $profile): array
    {
        return [
            'receptionistId' => $profile->receptionist_id,
            'accountId' => $profile->account_id,
            'fullName' => $profile->full_name,
            'identityNum' => $profile->identity_num,
            'gender' => $profile->gender,
            'phone' => $profile->phone,
            'address' => $profile->address,
            'dateOfBirth' => JavaDate::localDate($profile->getAttribute('date_of_birth')),
            'hireDate' => JavaDate::localDate($profile->getAttribute('hire_date')),
            'shift' => $profile->shift,
            'isActive' => $profile->is_active,
        ];
    }
}
