<?php

namespace App\Modules\Rbac\Services;

use App\Models\Role;
use App\Modules\Rbac\Repositories\AccountRepository;
use App\Modules\Rbac\Repositories\RoleRepository;
use App\Modules\Rbac\Resources\RoleResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class RoleService
{
    public function __construct(
        private RoleRepository $roleRepository,
        private AccountRepository $accountRepository,
    ) {}

    public function getAll(): array
    {
        return $this->roleRepository->findAll()->map(fn (Role $role) => RoleResponse::toResponse($role))->all();
    }

    public function getById(int $id): array
    {
        return RoleResponse::toResponse($this->findOrThrow($id));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request) {
            // QUIRK-NEW: the duplicate check uses the raw name but the saved name is uppercased, so "admin" passes the check and then hits the unique constraint.
            if ($this->roleRepository->existsByRoleName($request['roleName'])) {
                throw new DuplicateResourceException('Role name already exists: '.$request['roleName']);
            }
            $entity = new Role;
            $entity->role_name = mb_strtoupper($request['roleName'], 'UTF-8');
            $entity->description = $request['description'];

            return RoleResponse::toResponse($this->roleRepository->save($entity));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request) {
            $entity = $this->findOrThrow($id);
            if ($this->roleRepository->existsByRoleNameAndRoleIdNot($request['roleName'], $id)) {
                throw new DuplicateResourceException('Role name already exists: '.$request['roleName']);
            }
            if ($request['roleName'] !== null) {
                $entity->role_name = mb_strtoupper($request['roleName'], 'UTF-8');
            }
            if ($request['description'] !== null) {
                $entity->description = $request['description'];
            }

            return RoleResponse::toResponse($this->roleRepository->save($entity));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id) {
            $this->findOrThrow($id);
            if ($this->accountRepository->existsByRole_RoleId($id)) {
                throw new BusinessException('Cannot delete role: it is assigned to one or more accounts');
            }
            $this->roleRepository->deleteById($id);
        });
    }

    private function findOrThrow(int $id): Role
    {
        return $this->roleRepository->findById($id)
            ?? throw new ResourceNotFoundException('Role not found: '.$id);
    }
}
