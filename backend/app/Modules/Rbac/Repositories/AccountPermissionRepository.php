<?php

namespace App\Modules\Rbac\Repositories;

use App\Models\AccountPermission;
use Illuminate\Database\Eloquent\Collection;

class AccountPermissionRepository
{
    public function existsByPermission_PermissionId(int $permissionId): bool
    {
        return AccountPermission::query()->where('permission_id', $permissionId)->exists();
    }

    public function existsById(int $accountId, int $permissionId): bool
    {
        return AccountPermission::query()->where('account_id', $accountId)->where('permission_id', $permissionId)->exists();
    }

    public function save(AccountPermission $entity): AccountPermission
    {
        $entity->save();

        return $entity;
    }

    public function deleteById(int $accountId, int $permissionId): void
    {
        AccountPermission::findByCompositeKey(['account_id' => $accountId, 'permission_id' => $permissionId])?->delete();
    }

    /**
     * @return Collection<int, AccountPermission>
     */
    public function findAllByAccount_AccountId(int $accountId): Collection
    {
        return AccountPermission::query()->with(['account', 'permission'])->where('account_id', $accountId)->get();
    }
}
