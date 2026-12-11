<?php

namespace App\Modules\Staff\Services;

use App\Models\Receptionist;
use App\Modules\Staff\Repositories\AccountRepository;
use App\Modules\Staff\Repositories\ReceptionistRepository;
use App\Modules\Staff\Resources\ReceptionistResponse;
use App\Shared\Support\Sepay;
use App\Shared\Support\SpringPage;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class ReceptionistService
{
    public function __construct(
        private ReceptionistRepository $repository,
        private AccountRepository $accounts,
    ) {}

    public function getAll(SpringPage $page): array
    {
        [$profiles, $total] = $this->repository->findAll($page);

        return $page->toArray($profiles->map(ReceptionistResponse::fromModel(...))->all(), $total);
    }

    public function getById(int $id): array
    {
        return ReceptionistResponse::fromModel($this->findOrThrow($id));
    }

    public function getMe(?string $email): array
    {
        return ReceptionistResponse::fromModel($this->findByEmailOrThrow($email));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $profile = new Receptionist($this->attributes($request));
            if ($request['accountId'] !== null) {
                $account = $this->accounts->findById($request['accountId'])
                    ?? throw new RuntimeException('Account not found with id: '.$request['accountId']);
                $profile->account()->associate($account);
            }

            return ReceptionistResponse::fromModel($this->repository->save($profile));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $profile = $this->findOrThrow($id);
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return ReceptionistResponse::fromModel($this->repository->save($profile));
        });
    }

    public function updateMe(?string $email, array $request): array
    {
        return DB::transaction(function () use ($email, $request): array {
            $profile = $this->findByEmailOrThrow($email);
            // QUIRK-NEW: The duplicate check in /me raises 500, while update by ID relies on the DB constraint.
            if (! Sepay::isBlank($request['identityNum']) && $this->repository->existsByIdentityNumAndReceptionistIdNot($request['identityNum'], $profile->receptionist_id)) {
                throw new RuntimeException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }
            $profile->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));

            return ReceptionistResponse::fromModel($this->repository->save($profile));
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

    private function findOrThrow(int $id): Receptionist
    {
        return $this->repository->findById($id)
            ?? throw new RuntimeException('Receptionist not found with id: '.$id);
    }

    private function findByEmailOrThrow(?string $email): Receptionist
    {
        return $this->repository->findByAccount_Email($email)
            ?? throw new RuntimeException('Receptionist not found with email: '.($email ?? 'null'));
    }

    private function attributes(array $request): array
    {
        return [
            'full_name' => $request['fullName'],
            'identity_num' => $request['identityNum'],
            'gender' => $request['gender'],
            'phone' => $request['phone'],
            'address' => $request['address'],
            'date_of_birth' => $request['dateOfBirth'],
            'hire_date' => $request['hireDate'],
            'shift' => $request['shift'],
        ];
    }
}
