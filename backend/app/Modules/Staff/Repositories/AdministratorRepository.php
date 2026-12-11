<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Administrator;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class AdministratorRepository
{
    /** @return array{Collection<int, Administrator>, int} */
    public function findAll(SpringPage $page): array
    {
        return StaffPage::select(Administrator::with('account'), $page, [
            'administratorId' => 'administrator.administrator_id',
            'isActive' => 'administrator.is_active',
            'fullName' => 'administrator.full_name',
            'identityNum' => 'administrator.identity_num',
            'gender' => 'administrator.gender',
            'phone' => 'administrator.phone',
            'address' => 'administrator.address',
            'dateOfBirth' => 'administrator.date_of_birth',
            'hireDate' => 'administrator.hire_date',
        ], ['administrator.full_name', 'administrator.identity_num', 'administrator.gender', 'administrator.phone', 'administrator.address']);
    }

    public function findById(int $id): ?Administrator
    {
        return Administrator::find($id);
    }

    public function findByAccount_Email(?string $email): ?Administrator
    {
        return Administrator::whereHas('account', fn (Builder $account) => $account->where('email', $email))->first();
    }

    public function existsByIdentityNumAndAdministratorIdNot(string $identityNum, int $id): bool
    {
        return Administrator::where('identity_num', $identityNum)->where('administrator_id', '<>', $id)->exists();
    }

    public function existsByAccount_AccountId(int $accountId): bool
    {
        return Administrator::where('account_id', $accountId)->exists();
    }

    public function existsByIdentityNum(string $identityNum): bool
    {
        return Administrator::where('identity_num', $identityNum)->exists();
    }

    public function save(Administrator $profile): Administrator
    {
        $profile->save();

        return $profile;
    }
}
