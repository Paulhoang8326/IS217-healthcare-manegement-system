<?php

namespace App\Modules\Rbac\Services;

use App\Models\Permission;
use App\Modules\Rbac\Repositories\AccountPermissionRepository;
use App\Modules\Rbac\Repositories\PermissionRepository;
use App\Modules\Rbac\Repositories\RolePermissionRepository;
use App\Modules\Rbac\Resources\PermissionResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class PermissionService
{
    public function __construct(
        private PermissionRepository $permissionRepository,
        private RolePermissionRepository $rolePermissionRepository,
        private AccountPermissionRepository $accountPermissionRepository,
    ) {}

    public function getAll(): array
    {
        return $this->permissionRepository->findAll()->map(fn (Permission $permission) => PermissionResponse::toResponse($permission))->all();
    }

    public function getById(int $id): array
    {
        return PermissionResponse::toResponse($this->findOrThrow($id));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request) {
            if ($this->permissionRepository->existsByPermissionName($request['permissionName'])) {
                throw new DuplicateResourceException('Permission name already exists: '.$request['permissionName']);
            }
            $entity = new Permission;
            $entity->permission_name = $request['permissionName'];
            $entity->detail = $request['detail'];

            return PermissionResponse::toResponse($this->permissionRepository->save($entity));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request) {
            $entity = $this->findOrThrow($id);
            if ($this->permissionRepository->existsByPermissionNameAndPermissionIdNot($request['permissionName'], $id)) {
                throw new DuplicateResourceException('Permission name already exists: '.$request['permissionName']);
            }
            if ($request['permissionName'] !== null) {
                $entity->permission_name = $request['permissionName'];
            }
            if ($request['detail'] !== null) {
                $entity->detail = $request['detail'];
            }

            return PermissionResponse::toResponse($this->permissionRepository->save($entity));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id) {
            $this->findOrThrow($id);
            if ($this->rolePermissionRepository->existsByPermission_PermissionId($id)) {
                throw new BusinessException('Cannot delete permission: it is assigned to one or more roles');
            }
            if ($this->accountPermissionRepository->existsByPermission_PermissionId($id)) {
                throw new BusinessException('Cannot delete permission: it is assigned to one or more accounts');
            }
            $this->permissionRepository->deleteById($id);
        });
    }

    private function findOrThrow(int $id): Permission
    {
        return $this->permissionRepository->findById($id)
            ?? throw new ResourceNotFoundException('Permission not found: '.$id);
    }
}
