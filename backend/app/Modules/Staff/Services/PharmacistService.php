<?php

namespace App\Modules\Staff\Services;

use App\Models\Pharmacist;
use App\Modules\Staff\Repositories\AccountRepository;
use App\Modules\Staff\Repositories\PharmacistRepository;
use App\Modules\Staff\Resources\PharmacistResponse;
use App\Shared\Support\Sepay;
use App\Shared\Support\SpringPage;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class PharmacistService
{
    public function __construct(
        private PharmacistRepository $repository,
        private AccountRepository $accounts,
    ) {}

    public function getAll(SpringPage $page): array
    {
        [$profiles, $total] = $this->repository->findAll($page);

        return $page->toArray($profiles->map(PharmacistResponse::fromModel(...))->all(), $total);
    }

    public function getById(int $id): array
    {
        return PharmacistResponse::fromModel($this->findOrThrow($id));
    }

    public function getMe(?string $email): array
    {
        return PharmacistResponse::fromModel($this->findByEmailOrThrow($email));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $profile = new Pharmacist($this->attributes($request));
            if ($request['accountId'] !== null) {
                $account = $this->accounts->findById($request['accountId'])
                    ?? throw new RuntimeException('Account not found with id: '.$request['accountId']);
                $profile->account()->associate($account);
            }

            return PharmacistResponse::fromModel($this->repository->save($profile));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $profile = $this->findOrThrow($id);
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return PharmacistResponse::fromModel($this->repository->save($profile));
        });
    }

    public function updateMe(?string $email, array $request): array
    {
        return DB::transaction(function () use ($email, $request): array {
            $profile = $this->findByEmailOrThrow($email);
            // QUIRK-NEW: The duplicate check in /me raises 500, while update by ID relies on the DB constraint.
            if (! Sepay::isBlank($request['identityNum']) && $this->repository->existsByIdentityNumAndPharmacistIdNot($request['identityNum'], $profile->pharmacist_id)) {
                throw new RuntimeException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }
            if (! Sepay::isBlank($request['licenseNum']) && $this->repository->existsByLicenseNumAndPharmacistIdNot($request['licenseNum'], $profile->pharmacist_id)) {
                throw new RuntimeException('Số chứng chỉ hành nghề đã tồn tại: '.$request['licenseNum']);
            }
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return PharmacistResponse::fromModel($this->repository->save($profile));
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

    private function findOrThrow(int $id): Pharmacist
    {
        return $this->repository->findById($id)
            ?? throw new RuntimeException('Pharmacist not found with id: '.$id);
    }

    private function findByEmailOrThrow(?string $email): Pharmacist
    {
        return $this->repository->findByAccount_Email($email)
            ?? throw new RuntimeException('Pharmacist not found with email: '.($email ?? 'null'));
    }

    private function attributes(array $request): array
    {
        return [
            'full_name' => $request['fullName'],
            'qualification' => $request['qualification'],
            'license_num' => $request['licenseNum'],
            'identity_num' => $request['identityNum'],
            'gender' => $request['gender'],
            'phone' => $request['phone'],
            'address' => $request['address'],
            'date_of_birth' => $request['dateOfBirth'],
            'hire_date' => $request['hireDate'],
            'experience' => $request['experience'],
        ];
    }
}
