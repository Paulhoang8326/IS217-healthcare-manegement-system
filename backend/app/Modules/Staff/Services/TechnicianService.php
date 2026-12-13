<?php

namespace App\Modules\Staff\Services;

use App\Models\Technician;
use App\Modules\Staff\Repositories\AccountRepository;
use App\Modules\Staff\Repositories\TechnicianRepository;
use App\Modules\Staff\Resources\TechnicianResponse;
use App\Shared\Support\Sepay;
use App\Shared\Support\SpringPage;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class TechnicianService
{
    public function __construct(
        private TechnicianRepository $repository,
        private AccountRepository $accounts,
    ) {}

    public function getAll(SpringPage $page): array
    {
        [$profiles, $total] = $this->repository->findAll($page);

        return $page->toArray($profiles->map(TechnicianResponse::fromModel(...))->all(), $total);
    }

    public function getById(int $id): array
    {
        return TechnicianResponse::fromModel($this->findOrThrow($id));
    }

    public function getMe(?string $email): array
    {
        return TechnicianResponse::fromModel($this->findByEmailOrThrow($email));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $profile = new Technician($this->attributes($request));
            if ($request['accountId'] !== null) {
                $account = $this->accounts->findById($request['accountId'])
                    ?? throw new RuntimeException('Account not found with id: '.$request['accountId']);
                $profile->account()->associate($account);
            }

            return TechnicianResponse::fromModel($this->repository->save($profile));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $profile = $this->findOrThrow($id);
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return TechnicianResponse::fromModel($this->repository->save($profile));
        });
    }

    public function updateMe(?string $email, array $request): array
    {
        return DB::transaction(function () use ($email, $request): array {
            $profile = $this->findByEmailOrThrow($email);
            // QUIRK-NEW: The duplicate check in /me raises 500, while update by ID relies on the DB constraint.
            if (! Sepay::isBlank($request['identityNum']) && $this->repository->existsByIdentityNumAndTechnicianIdNot($request['identityNum'], $profile->technician_id)) {
                throw new RuntimeException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return TechnicianResponse::fromModel($this->repository->save($profile));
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

    private function findOrThrow(int $id): Technician
    {
        return $this->repository->findById($id)
            ?? throw new RuntimeException('Technician not found with id: '.$id);
    }

    private function findByEmailOrThrow(?string $email): Technician
    {
        return $this->repository->findByAccount_Email($email)
            ?? throw new RuntimeException('Technician not found with email: '.($email ?? 'null'));
    }

    private function attributes(array $request): array
    {
        return [
            'full_name' => $request['fullName'],
            'qualification' => $request['qualification'],
            'specialty_area' => $request['specialtyArea'],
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
