<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Receptionist;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class ReceptionistRepository
{
    /** @return array{Collection<int, Receptionist>, int} */
    public function findAll(SpringPage $page): array
    {
        return StaffPage::select(Receptionist::query(), $page, [
            'receptionistId' => 'receptionist.receptionist_id',
            'isActive' => 'receptionist.is_active',
            'fullName' => 'receptionist.full_name',
            'identityNum' => 'receptionist.identity_num',
            'gender' => 'receptionist.gender',
            'phone' => 'receptionist.phone',
            'address' => 'receptionist.address',
            'dateOfBirth' => 'receptionist.date_of_birth',
            'hireDate' => 'receptionist.hire_date',
            'shift' => 'receptionist.shift',
        ], ['receptionist.full_name', 'receptionist.identity_num', 'receptionist.gender', 'receptionist.phone', 'receptionist.address', 'receptionist.shift']);
    }

    public function findById(int $id): ?Receptionist
    {
        return Receptionist::find($id);
    }

    public function findByAccount_Email(?string $email): ?Receptionist
    {
        return Receptionist::whereHas('account', fn (Builder $account) => $account->where('email', $email))->first();
    }

    public function existsByIdentityNumAndReceptionistIdNot(string $identityNum, int $id): bool
    {
        return Receptionist::where('identity_num', $identityNum)->where('receptionist_id', '<>', $id)->exists();
    }

    public function save(Receptionist $profile): Receptionist
    {
        $profile->save();

        return $profile;
    }
}
