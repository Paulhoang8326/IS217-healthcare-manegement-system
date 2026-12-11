<?php

namespace App\Modules\Staff\Resources;

use App\Models\Accountant;
use App\Shared\Support\JavaDate;

final class AccountantResponse
{
    public static function fromModel(Accountant $profile): array
    {
        return [
            'accountantId' => $profile->accountant_id,
            'accountId' => $profile->account_id,
            'fullName' => $profile->full_name,
            'qualification' => $profile->qualification,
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
