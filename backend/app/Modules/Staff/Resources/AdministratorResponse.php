<?php

namespace App\Modules\Staff\Resources;

use App\Models\Administrator;
use App\Shared\Support\JavaDate;

final class AdministratorResponse
{
    public static function fromModel(Administrator $profile): array
    {
        return [
            'administratorId' => $profile->administrator_id,
            'accountId' => $profile->account?->account_id,
            'email' => $profile->account?->email,
            'fullName' => $profile->full_name,
            'identityNum' => $profile->identity_num,
            'gender' => $profile->gender,
            'phone' => $profile->phone,
            'address' => $profile->address,
            'dateOfBirth' => JavaDate::localDate($profile->getAttribute('date_of_birth')),
            'hireDate' => JavaDate::localDate($profile->getAttribute('hire_date')),
            'isActive' => $profile->is_active,
        ];
    }
}
