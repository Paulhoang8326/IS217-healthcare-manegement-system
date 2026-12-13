<?php

namespace App\Modules\Rbac\Repositories;

use App\Models\RolePermission;
use Illuminate\Database\Eloquent\Collection;

class RolePermissionRepository
{
    public function existsByPermission_PermissionId(int $permissionId): bool
    {
        return RolePermission::query()->where('permission_id', $permissionId)->exists();
    }

    public function existsById(int $roleId, int $permissionId): bool
    {
        return RolePermission::query()->where('role_id', $roleId)->where('permission_id', $permissionId)->exists();
    }

    public function save(RolePermission $entity): RolePermission
    {
        $entity->save();

        return $entity;
    }

    public function deleteById(int $roleId, int $permissionId): void
    {
        RolePermission::findByCompositeKey(['role_id' => $roleId, 'permission_id' => $permissionId])?->delete();
    }

    /**
     * @return Collection<int, RolePermission>
     */
    public function findAllByRole_RoleId(int $roleId): Collection
    {
        return RolePermission::query()->with(['role', 'permission'])->where('role_id', $roleId)->get();
    }
}
