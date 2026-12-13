<?php

namespace App\Modules\Rbac\Repositories;

use App\Models\Account;

class AccountRepository
{
    public function findById(int $id): ?Account
    {
        return Account::query()->with('role')->where('account_id', $id)->first();
    }

    public function existsByRole_RoleId(int $roleId): bool
    {
        return Account::query()->where('role_id', $roleId)->exists();
    }
}
