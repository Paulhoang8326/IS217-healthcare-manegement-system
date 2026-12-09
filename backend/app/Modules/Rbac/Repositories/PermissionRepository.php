<?php

namespace App\Modules\Rbac\Repositories;

use App\Models\Permission;
use Illuminate\Database\Eloquent\Collection;

class PermissionRepository
{
    /**
     * @return Collection<int, Permission>
     */
    public function findAll(): Collection
    {
        return Permission::query()->get();
    }

    public function findById(int $id): ?Permission
    {
        return Permission::query()->where('permission_id', $id)->first();
    }

    public function existsByPermissionName(string $permissionName): bool
    {
        return Permission::query()->where('permission_name', $permissionName)->exists();
    }

    public function existsByPermissionNameAndPermissionIdNot(string $permissionName, int $permissionId): bool
    {
        return Permission::query()->where('permission_name', $permissionName)->where('permission_id', '<>', $permissionId)->exists();
    }

    public function save(Permission $entity): Permission
    {
        $entity->save();

        return $entity;
    }

    public function deleteById(int $id): void
    {
        $this->findById($id)?->delete();
    }
}
