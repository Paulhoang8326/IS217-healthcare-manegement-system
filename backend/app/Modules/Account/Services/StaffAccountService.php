<?php

namespace App\Modules\Account\Services;

use App\Models\Account;
use App\Models\Accountant;
use App\Models\Administrator;
use App\Models\Doctor;
use App\Models\Pharmacist;
use App\Models\Receptionist;
use App\Models\Technician;
use App\Modules\Account\Repositories\AccountRepository;
use App\Modules\Account\Repositories\RoleRepository;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class StaffAccountService
{
    private const PROFILES = [
        'ADMIN' => Administrator::class,
        'DOCTOR' => Doctor::class,
        'RECEPTIONIST' => Receptionist::class,
        'TECHNICIAN' => Technician::class,
        'PHARMACIST' => Pharmacist::class,
        'ACCOUNTANT' => Accountant::class,
    ];

    public function __construct(
        private AccountRepository $accounts,
        private RoleRepository $roles,
        private BcryptPasswordEncoder $passwordEncoder,
    ) {}

    /** @return Builder<Account> */
    private function activeStaff(): Builder
    {
        return Account::with('role')->where('is_active', 1)
            ->whereHas('role', fn (Builder $roles) => $roles->whereNotIn('role_name', ['PATIENT', 'ROLE_PATIENT']));
    }

    public function getAll(): array
    {
        $accounts = $this->activeStaff()->get(['account_id', 'email', 'role_id', 'is_active']);
        $rows = [];
        foreach ($accounts->groupBy('role.role_name') as $roleName => $group) {
            $model = self::PROFILES[$roleName] ?? null;
            $names = $model ? $model::whereIn('account_id', $group->modelKeys())->pluck('full_name', 'account_id') : [];
            foreach ($group as $account) {
                $rows[] = $this->toResponse($account, $names[$account->account_id] ?? null);
            }
        }

        return $rows;
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $account = $this->activeStaff()->lockForUpdate()->find($id)
                ?? throw new ResourceNotFoundException('Account not found: '.$id);
            if ($request['email'] !== $account->email && $this->accounts->existsByEmail($request['email'])) {
                throw new DuplicateResourceException('Email already exists: '.$request['email']);
            }
            $role = $this->roles->findById($request['roleId'])
                ?? throw new ResourceNotFoundException('Role not found: '.$request['roleId']);
            $model = self::PROFILES[$role->role_name]
                ?? throw new BusinessException('Vai trò này không có hồ sơ nhân sự');

            $account->email = $request['email'];
            $account->role()->associate($role);
            $account->is_active = $request['isActive'] ?? $account->is_active;
            if ($request['password'] !== null) {
                $account->password_hash = $this->passwordEncoder->encode($request['password']);
            }
            $this->accounts->save($account);

            $profile = $model::firstOrNew(['account_id' => $id]);
            if (! $profile->exists && ($profile instanceof Doctor || $profile instanceof Pharmacist)) {
                $profile->license_num = 'PENDING-'.$id;
            }
            $profile->full_name = $request['fullName'];
            ProfileConstraints::assertFullNameFits($profile);
            $profile->save();

            return $this->toResponse($account, $profile->full_name);
        });
    }

    private function toResponse(Account $account, ?string $fullName): array
    {
        return [
            'accountId' => $account->account_id, 'email' => $account->email,
            'roleId' => $account->role_id, 'roleName' => $account->role->role_name,
            'isActive' => $account->is_active, 'fullName' => $fullName ?? 'Chưa cập nhật',
        ];
    }
}
