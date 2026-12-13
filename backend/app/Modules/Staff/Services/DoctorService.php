<?php

namespace App\Modules\Staff\Services;

use App\Models\Doctor;
use App\Models\Specialty;
use App\Modules\Staff\Repositories\AccountRepository;
use App\Modules\Staff\Repositories\DoctorRepository;
use App\Modules\Staff\Repositories\SpecialtyRepository;
use App\Modules\Staff\Resources\DoctorResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\Sepay;
use App\Shared\Support\SpringPage;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class DoctorService
{
    public function __construct(
        private DoctorRepository $repository,
        private AccountRepository $accounts,
        private SpecialtyRepository $specialties,
    ) {}

    public function getAll(SpringPage $page): array
    {
        [$profiles, $total] = $this->repository->findAll($page);

        return $page->toArray($profiles->map(DoctorResponse::fromModel(...))->all(), $total);
    }

    public function getById(int $doctorId): array
    {
        // QUIRK-NEW: Java calls save in findOrThrow, but getById's read-only transaction does not flush it.
        // Baseline: contract-tests/evidence/runtime-findings.json, doctorReadOnlyPersistence.
        return DoctorResponse::fromModel($this->findOrThrow($doctorId));
    }

    public function getMe(?string $email): array
    {
        // Java's read-only /me lookup uses account.email and preserves the profile's active state.
        return DoctorResponse::fromModel($this->findByEmailOrThrow($email));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            // QUIRK-NEW: The DTO allows null, but findById rejects a null ID.
            $accountId = $request['accountId'] ?? throw new RuntimeException('The given id must not be null');
            $account = $this->accounts->findById($accountId)
                ?? throw new ResourceNotFoundException('Không tìm thấy tài khoản với id: '.$accountId);
            if ($account->is_active !== 1) {
                throw new ResourceNotFoundException('Tài khoản không hoạt động với id: '.$accountId);
            }
            if ($this->repository->existsByAccount_AccountId($accountId)) {
                throw new DuplicateResourceException('Account đã được liên kết với bác sĩ khác');
            }
            if ($this->repository->existsByLicenseNum($request['licenseNum'])) {
                throw new DuplicateResourceException('Số giấy phép hành nghề đã tồn tại: '.$request['licenseNum']);
            }
            if ($request['identityNum'] !== null && $this->repository->existsByIdentityNum($request['identityNum'])) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }

            // Java create always resolves specialtyId, although the DTO has no NotNull constraint.
            $specialty = $this->findActiveSpecialtyOrThrow($request['specialtyId']);
            $doctor = new Doctor($this->attributes($request));
            $doctor->account()->associate($account);
            $doctor->specialty()->associate($specialty);
            $doctor->specialization = $specialty->specialty_name;
            $doctor->is_active = 1;

            return DoctorResponse::fromModel($this->repository->save($doctor));
        });
    }

    public function update(int $doctorId, array $request): array
    {
        return DB::transaction(function () use ($doctorId, $request): array {
            $doctor = $this->findOrThrow($doctorId);
            // Unlike updateMe, Java update always resolves specialtyId before duplicate checks.
            $specialty = $this->findActiveSpecialtyOrThrow($request['specialtyId']);

            // QUIRK-NEW: The duplicate query excludes the path ID, even if lookup fell back to account ID.
            if ($this->repository->existsByLicenseNumAndDoctorIdNot($request['licenseNum'], $doctorId)) {
                throw new DuplicateResourceException('Số giấy phép hành nghề đã tồn tại: '.$request['licenseNum']);
            }
            if ($request['identityNum'] !== null && $this->repository->existsByIdentityNumAndDoctorIdNot($request['identityNum'], $doctorId)) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }

            $this->updateEntityFromRequest($request, $doctor);
            $doctor->specialty()->associate($specialty);
            $doctor->specialization = $specialty->specialty_name;

            return DoctorResponse::fromModel($this->repository->save($doctor));
        });
    }

    public function updateMe(?string $email, array $request): array
    {
        return DB::transaction(function () use ($email, $request): array {
            $doctor = $this->findByEmailOrThrow($email);
            if ($request['specialtyId'] !== null) {
                $specialty = $this->findActiveSpecialtyOrThrow($request['specialtyId']);
                $doctor->specialty()->associate($specialty);
                $doctor->specialization = $specialty->specialty_name;
            }

            if ($request['licenseNum'] !== null && ! Sepay::isBlank($request['licenseNum'])
                && $this->repository->existsByLicenseNumAndDoctorIdNot($request['licenseNum'], $doctor->doctor_id)) {
                throw new DuplicateResourceException('Số giấy phép hành nghề đã tồn tại: '.$request['licenseNum']);
            }
            if ($request['identityNum'] !== null && ! Sepay::isBlank($request['identityNum'])
                && $this->repository->existsByIdentityNumAndDoctorIdNot($request['identityNum'], $doctor->doctor_id)) {
                throw new DuplicateResourceException('Số CCCD đã tồn tại: '.$request['identityNum']);
            }

            $this->updateEntityFromRequest($request, $doctor);

            return DoctorResponse::fromModel($this->repository->save($doctor));
        });
    }

    public function delete(int $doctorId): void
    {
        DB::transaction(function () use ($doctorId): void {
            $doctor = $this->findOrThrow($doctorId);
            // Java deactivates the doctor profile independently of its linked account.
            $doctor->is_active = 0;
            $this->repository->save($doctor);
        });
    }

    private function findOrThrow(int $id): Doctor
    {
        $doctor = $this->repository->findById($id) ?? $this->repository->findByAccount_AccountId($id)
            ?? throw new ResourceNotFoundException('[SVC] Không tìm thấy bác sĩ với id: '.$id);

        // QUIRK-NEW: Reactivate in memory: getById does not flush; update/delete save in their own transactions.
        if (! $doctor->isActive()) {
            $doctor->is_active = 1;
        }

        return $doctor;
    }

    private function findByEmailOrThrow(?string $email): Doctor
    {
        return $this->repository->findByAccount_Email($email)
            ?? throw new ResourceNotFoundException('Bác sĩ không tồn tại cho tài khoản email: '.($email ?? 'null'));
    }

    private function findActiveSpecialtyOrThrow(?int $id): Specialty
    {
        $specialty = $this->specialties->findById($id ?? throw new RuntimeException('The given id must not be null'));
        if ($specialty === null || ! $specialty->isActive()) {
            throw new ResourceNotFoundException('Không tìm thấy chuyên khoa với id: '.$id);
        }

        return $specialty;
    }

    private function updateEntityFromRequest(array $request, Doctor $doctor): void
    {
        // Match DoctorMapper: null fields are unchanged; only fullName/licenseNum also skip blank strings.
        foreach ($this->attributes($request) as $attribute => $value) {
            if ($value === null || (in_array($attribute, ['full_name', 'license_num'], true) && Sepay::isBlank($value))) {
                continue;
            }

            $doctor->setAttribute($attribute, $value);
        }
    }

    private function attributes(array $request): array
    {
        return [
            'full_name' => $request['fullName'],
            'license_num' => $request['licenseNum'],
            'identity_num' => $request['identityNum'],
            'qualification' => $request['qualification'],
            'specialization' => $request['specialization'],
            'gender' => Sepay::isBlank($request['gender']) ? $request['gender'] : strtoupper(Sepay::trim($request['gender'])),
            'phone' => $request['phone'],
            'address' => $request['address'],
            'date_of_birth' => $request['dateOfBirth'],
            'hire_date' => $request['hireDate'],
            'experience' => $request['experience'],
        ];
    }
}
