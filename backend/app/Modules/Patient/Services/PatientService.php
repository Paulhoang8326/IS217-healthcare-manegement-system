<?php

namespace App\Modules\Patient\Services;

use App\Models\Patient;
use App\Modules\Patient\Repositories\AccountRepository;
use App\Modules\Patient\Repositories\PatientRepository;
use App\Modules\Patient\Resources\PatientResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\Sepay;
use App\Shared\Support\SpringPage;
use Illuminate\Support\Facades\DB;

class PatientService
{
    public function __construct(
        private PatientRepository $repository,
        private AccountRepository $accounts,
    ) {}

    public function getAll(SpringPage $page): array
    {
        // PatientServiceImpl#getAll is read-only and filters only the patient's active state.
        [$patients, $total] = $this->repository->findAllByIsActive(1, $page);

        return $page->toArray($patients->map(PatientResponse::fromModel(...))->all(), $total);
    }

    public function getById(int $id): array
    {
        return PatientResponse::fromModel($this->findOrThrow($id));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $account = null;
            if ($request['accountId'] !== null) {
                $account = $this->accounts->findById($request['accountId'])
                    ?? throw new ResourceNotFoundException('Không tìm thấy tài khoản với id: '.$request['accountId']);

                if ($account->is_active !== 1) {
                    throw new ResourceNotFoundException('Tài khoản không hoạt động với id: '.$request['accountId']);
                }
                if ($this->repository->existsByAccount_AccountId($request['accountId'])) {
                    throw new DuplicateResourceException('Tài khoản đã được liên kết với bệnh nhân khác');
                }
            }

            // Unlike updateMe, create checks every nonnull identity number, including blank strings.
            if ($request['identityNum'] !== null && $this->repository->existsByIdentityNum($request['identityNum'])) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }

            $patient = new Patient($this->attributes($request));
            $patient->is_active = 1;
            $patient->account()->associate($account);

            return PatientResponse::fromModel($this->repository->save($patient));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $patient = $this->findOrThrow($id);

            // PatientServiceImpl#update checks every nonnull CCCD, including blank strings.
            if ($request['identityNum'] !== null
                && $this->repository->existsByIdentityNumAndPatientIdNot($request['identityNum'], $id)) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }

            $this->updateEntityFromRequest($request, $patient);

            return PatientResponse::fromModel($this->repository->save($patient));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id): void {
            $patient = $this->findOrThrow($id);
            $patient->is_active = 0;
            $this->repository->save($patient);
        });
    }

    public function getMe(?string $email): array
    {
        // PatientServiceImpl#getMe looks up the principal's email without an active filter.
        $patient = $this->repository->findByAccount_Email($email)
            ?? throw new ResourceNotFoundException('Patient not found with email: '.($email ?? 'null'));

        return PatientResponse::fromModel($patient);
    }

    public function updateMe(?string $email, array $request): array
    {
        return DB::transaction(function () use ($email, $request): array {
            $patient = $this->repository->findByAccount_Email($email)
                ?? throw new ResourceNotFoundException('Patient not found with email: '.($email ?? 'null'));

            // Keep updateMe's nonblank check and English message distinct from update by ID.
            if ($request['identityNum'] !== null && ! Sepay::isBlank($request['identityNum'])
                && $this->repository->existsByIdentityNumAndPatientIdNot($request['identityNum'], $patient->patient_id)) {
                throw new DuplicateResourceException('Identity number already exists: '.$request['identityNum']);
            }

            $this->updateEntityFromRequest($request, $patient);

            return PatientResponse::fromModel($this->repository->save($patient));
        });
    }

    public function search(string $query): array
    {
        $patient = $this->repository->findByIdentityNumOrPhone($query)
            ?? throw new ResourceNotFoundException('Không tìm thấy bệnh nhân với: '.$query);

        return PatientResponse::fromModel($patient);
    }

    private function findOrThrow(int $id): Patient
    {
        $patient = $this->repository->findById($id);
        if ($patient === null || $patient->is_active !== 1) {
            throw new ResourceNotFoundException('Không tìm thấy bệnh nhân với id: '.$id);
        }

        return $patient;
    }

    private function updateEntityFromRequest(array $request, Patient $patient): void
    {
        // PatientMapper updates only nonnull fields and never changes account or isActive.
        $patient->fill(array_filter($this->attributes($request), fn ($value) => $value !== null));
    }

    private function attributes(array $request): array
    {
        return [
            'full_name' => $request['fullName'],
            'gender' => $this->normalizeGender($request['gender']),
            'date_of_birth' => $request['dateOfBirth'],
            'phone' => $request['phone'],
            'address' => $request['address'],
            'identity_num' => $request['identityNum'],
            'medical_history' => $request['medicalHistory'],
            'allergy' => $request['allergy'],
        ];
    }

    private function normalizeGender(?string $gender): ?string
    {
        if (Sepay::isBlank($gender)) {
            return $gender;
        }

        return match ($normalized = mb_strtoupper(Sepay::trim($gender), 'UTF-8')) {
            'NAM' => 'MALE',
            'NỮ' => 'FEMALE',
            'KHÁC' => 'OTHER',
            default => $normalized,
        };
    }
}
