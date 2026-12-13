<?php

namespace App\Modules\Rbac\Repositories;

use App\Models\Role;
use Illuminate\Database\Eloquent\Collection;

class RoleRepository
{
    /**
     * @return Collection<int, Role>
     */
    public function findAll(): Collection
    {
        return Role::query()->get();
    }

    public function findById(int $id): ?Role
    {
        return Role::query()->where('role_id', $id)->first();
    }

    public function existsByRoleName(string $roleName): bool
    {
        return Role::query()->where('role_name', $roleName)->exists();
    }

    public function existsByRoleNameAndRoleIdNot(string $roleName, int $roleId): bool
    {
        return Role::query()->where('role_name', $roleName)->where('role_id', '<>', $roleId)->exists();
    }

    public function save(Role $entity): Role
    {
        $entity->save();

        return $entity;
    }

    public function deleteById(int $id): void
    {
        $this->findById($id)?->delete();
    }
}
