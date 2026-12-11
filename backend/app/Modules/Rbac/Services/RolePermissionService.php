<?php

namespace App\Modules\Rbac\Services;

use App\Models\RolePermission;
use App\Modules\Rbac\Repositories\PermissionRepository;
use App\Modules\Rbac\Repositories\RolePermissionRepository;
use App\Modules\Rbac\Repositories\RoleRepository;
use App\Modules\Rbac\Resources\RolePermissionResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class RolePermissionService
{
    public function __construct(
        private RolePermissionRepository $rolePermissionRepository,
        private RoleRepository $roleRepository,
        private PermissionRepository $permissionRepository,
    ) {}

    public function assign(array $request): array
    {
        return DB::transaction(function () use ($request) {
            $role = $this->roleRepository->findById($request['roleId'])
                ?? throw new ResourceNotFoundException('Role not found: '.$request['roleId']);
            $permission = $this->permissionRepository->findById($request['permissionId'])
                ?? throw new ResourceNotFoundException('Permission not found: '.$request['permissionId']);
            if ($this->rolePermissionRepository->existsById($request['roleId'], $request['permissionId'])) {
                throw new DuplicateResourceException('Role already has this permission');
            }
            $entity = new RolePermission;
            $entity->role_id = $request['roleId'];
            $entity->permission_id = $request['permissionId'];
            $entity->setRelation('role', $role);
            $entity->setRelation('permission', $permission);

            return RolePermissionResponse::toResponse($this->rolePermissionRepository->save($entity));
        });
    }

    public function revoke(array $request): void
    {
        DB::transaction(function () use ($request) {
            if (! $this->rolePermissionRepository->existsById($request['roleId'], $request['permissionId'])) {
                throw new ResourceNotFoundException('Role does not have this permission');
            }
            $this->rolePermissionRepository->deleteById($request['roleId'], $request['permissionId']);
        });
    }

    public function getByRoleId(int $roleId): array
    {
        $this->roleRepository->findById($roleId)
            ?? throw new ResourceNotFoundException('Role not found: '.$roleId);

        return $this->rolePermissionRepository->findAllByRole_RoleId($roleId)
            ->map(fn (RolePermission $entity) => RolePermissionResponse::toResponse($entity))->all();
    }
}
