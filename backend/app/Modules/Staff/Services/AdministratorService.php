<?php

namespace App\Modules\Staff\Services;

use App\Models\Administrator;
use App\Modules\Staff\Repositories\AccountRepository;
use App\Modules\Staff\Repositories\AdministratorRepository;
use App\Modules\Staff\Resources\AdministratorResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\Sepay;
use App\Shared\Support\SpringPage;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class AdministratorService
{
    public function __construct(
        private AdministratorRepository $repository,
        private AccountRepository $accounts,
    ) {}

    public function getAll(SpringPage $page): array
    {
        [$profiles, $total] = $this->repository->findAll($page);

        return $page->toArray($profiles->map(AdministratorResponse::fromModel(...))->all(), $total);
    }

    public function getById(int $id): array
    {
        return AdministratorResponse::fromModel($this->findOrThrow($id));
    }

    public function getMe(?string $email): array
    {
        return AdministratorResponse::fromModel($this->findByEmailOrThrow($email));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            // QUIRK-NEW: The DTO allows null, but findById rejects a null ID.
            $accountId = $request['accountId'] ?? throw new RuntimeException('The given id must not be null');
            $account = $this->accounts->findById($accountId)
                ?? throw new ResourceNotFoundException('Không tìm thấy tài khoản với id: '.$accountId);
            if ($this->repository->existsByAccount_AccountId($accountId)) {
                throw new DuplicateResourceException('Tài khoản này đã có hồ sơ quản trị viên');
            }
            if ($request['identityNum'] !== null && $this->repository->existsByIdentityNum($request['identityNum'])) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }

            $profile = new Administrator($this->attributes($request));
            $profile->account()->associate($account);

            return AdministratorResponse::fromModel($this->repository->save($profile));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $profile = $this->findOrThrow($id);
            if ($request['identityNum'] !== null && $this->repository->existsByIdentityNumAndAdministratorIdNot($request['identityNum'], $id)) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return AdministratorResponse::fromModel($this->repository->save($profile));
        });
    }

    public function updateMe(?string $email, array $request): array
    {
        return DB::transaction(function () use ($email, $request): array {
            $profile = $this->findByEmailOrThrow($email);
            if (! Sepay::isBlank($request['identityNum']) && $this->repository->existsByIdentityNumAndAdministratorIdNot($request['identityNum'], $profile->administrator_id)) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return AdministratorResponse::fromModel($this->repository->save($profile));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id): void {
            $profile = $this->findOrThrow($id);
            $profile->is_active = 0;
            $this->repository->save($profile);
        });
    }

    private function findOrThrow(int $id): Administrator
    {
        return $this->repository->findById($id)
            ?? throw new ResourceNotFoundException('Không tìm thấy quản trị viên với id: '.$id);
    }

    private function findByEmailOrThrow(?string $email): Administrator
    {
        return $this->repository->findByAccount_Email($email)
            ?? throw new ResourceNotFoundException('Tài khoản quản trị không tồn tại cho email: '.($email ?? 'null'));
    }

    private function attributes(array $request): array
    {
        return [
            'full_name' => $request['fullName'],
            'identity_num' => $request['identityNum'],
            'gender' => Sepay::isBlank($request['gender']) ? $request['gender'] : strtoupper(Sepay::trim($request['gender'])),
            'phone' => $request['phone'],
            'address' => $request['address'],
            'date_of_birth' => $request['dateOfBirth'],
            'hire_date' => $request['hireDate'],
        ];
    }
}
