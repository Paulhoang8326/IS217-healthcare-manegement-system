<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Accountant;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class AccountantRepository
{
    /** @return array{Collection<int, Accountant>, int} */
    public function findAll(SpringPage $page): array
    {
        return StaffPage::select(Accountant::query(), $page, [
            'accountantId' => 'accountant.accountant_id',
            'isActive' => 'accountant.is_active',
            'fullName' => 'accountant.full_name',
            'qualification' => 'accountant.qualification',
            'identityNum' => 'accountant.identity_num',
            'gender' => 'accountant.gender',
            'phone' => 'accountant.phone',
            'address' => 'accountant.address',
            'dateOfBirth' => 'accountant.date_of_birth',
            'hireDate' => 'accountant.hire_date',
            'experience' => 'accountant.experience',
        ], ['accountant.full_name', 'accountant.qualification', 'accountant.identity_num', 'accountant.gender', 'accountant.phone', 'accountant.address']);
    }

    public function findById(int $id): ?Accountant
    {
        return Accountant::find($id);
    }

    public function findByAccount_Email(?string $email): ?Accountant
    {
        return Accountant::whereHas('account', fn (Builder $account) => $account->where('email', $email))->first();
    }

    public function existsByIdentityNumAndAccountantIdNot(string $identityNum, int $id): bool
    {
        return Accountant::where('identity_num', $identityNum)->where('accountant_id', '<>', $id)->exists();
    }

    public function save(Accountant $profile): Accountant
    {
        $profile->save();

        return $profile;
    }
}
