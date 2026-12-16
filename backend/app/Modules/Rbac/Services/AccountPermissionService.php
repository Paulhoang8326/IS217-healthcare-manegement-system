<?php

namespace App\Modules\Rbac\Services;

use App\Models\Account;
use App\Models\AccountPermission;
use App\Modules\Rbac\Repositories\AccountPermissionRepository;
use App\Modules\Rbac\Repositories\AccountRepository;
use App\Modules\Rbac\Repositories\PermissionRepository;
use App\Modules\Rbac\Repositories\RolePermissionRepository;
use App\Modules\Rbac\Resources\AccountPermissionResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class AccountPermissionService
{
    public function __construct(
        private AccountPermissionRepository $accountPermissionRepository,
        private AccountRepository $accountRepository,
        private PermissionRepository $permissionRepository,
        private RolePermissionRepository $rolePermissionRepository,
    ) {}

    public function assign(array $request): array
    {
        return DB::transaction(function () use ($request) {
            $account = $this->findActiveAccount($request['accountId']);
            $permission = $this->permissionRepository->findById($request['permissionId'])
                ?? throw new ResourceNotFoundException('Permission not found: '.$request['permissionId']);
            if ($this->accountPermissionRepository->existsById($request['accountId'], $request['permissionId'])) {
                throw new DuplicateResourceException('This permission is already assigned to this account');
            }
            if ($this->rolePermissionRepository->existsById($account->role->role_id, $request['permissionId'])) {
                throw new DuplicateResourceException("Account's role already has this permission");
            }
            $entity = new AccountPermission;
            $entity->account_id = $request['accountId'];
            $entity->permission_id = $request['permissionId'];
            $entity->setRelation('account', $account);
            $entity->setRelation('permission', $permission);

            return AccountPermissionResponse::toResponse($this->accountPermissionRepository->save($entity));
        });
    }

    public function revoke(array $request): void
    {
        DB::transaction(function () use ($request) {
            if (! $this->accountPermissionRepository->existsById($request['accountId'], $request['permissionId'])) {
                throw new ResourceNotFoundException('This permission is not assigned to this account');
            }
            $this->accountPermissionRepository->deleteById($request['accountId'], $request['permissionId']);
        });
    }

    public function getByAccountId(int $accountId): array
    {
        $this->findActiveAccount($accountId);

        return $this->accountPermissionRepository->findAllByAccount_AccountId($accountId)
            ->map(fn (AccountPermission $entity) => AccountPermissionResponse::toResponse($entity))->all();
    }

    private function findActiveAccount(int $accountId): Account
    {
        $account = $this->accountRepository->findById($accountId);
        if ($account === null || $account->is_active !== 1) {
            throw new ResourceNotFoundException('Account not found: '.$accountId);
        }

        return $account;
    }
}
