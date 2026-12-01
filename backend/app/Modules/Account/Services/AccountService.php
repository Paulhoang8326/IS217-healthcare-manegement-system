<?php

namespace App\Modules\Account\Services;

use App\Models\Account;
use App\Models\Accountant;
use App\Models\Administrator;
use App\Models\Doctor;
use App\Models\Pharmacist;
use App\Models\Receptionist;
use App\Models\Technician;
use App\Modules\Account\Repositories\AccountantRepository;
use App\Modules\Account\Repositories\AccountRepository;
use App\Modules\Account\Repositories\AdministratorRepository;
use App\Modules\Account\Repositories\DoctorRepository;
use App\Modules\Account\Repositories\PatientRepository;
use App\Modules\Account\Repositories\PharmacistRepository;
use App\Modules\Account\Repositories\ReceptionistRepository;
use App\Modules\Account\Repositories\RoleRepository;
use App\Modules\Account\Repositories\TechnicianRepository;
use App\Modules\Account\Resources\AccountMapper;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\SpringPage as Pagination;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class AccountService
{
    public function __construct(
        private AccountRepository $accountRepository,
        private RoleRepository $roleRepository,
        private DoctorRepository $doctorRepository,
        private PatientRepository $patientRepository,
        private ReceptionistRepository $receptionistRepository,
        private PharmacistRepository $pharmacistRepository,
        private TechnicianRepository $technicianRepository,
        private AccountantRepository $accountantRepository,
        private AdministratorRepository $administratorRepository,
        private AccountMapper $accountMapper,
        private BcryptPasswordEncoder $passwordEncoder,
    ) {}

    public function getAll(Pagination $pageable): array
    {
        [$accounts, $total] = $this->accountRepository->findAllByIsActive(1, $pageable);

        return $pageable->toArray($accounts->map(fn (Account $account) => $this->accountMapper->toResponse($account))->all(), $total);
    }

    public function getById(int $id): array
    {
        return $this->accountMapper->toResponse($this->findOrThrow($id));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            if ($this->accountRepository->existsByEmail($request['email'])) {
                throw new DuplicateResourceException('Email already exists: '.$request['email']);
            }
            $role = $this->roleRepository->findById($request['roleId'])
                ?? throw new ResourceNotFoundException('Role not found: '.$request['roleId']);
            // Password is required when creating an account.
            if ($request['password'] === null || preg_match('/^[\x09-\x0d\x1c-\x20\x{1680}\x{2000}-\x{2006}\x{2008}-\x{200a}\x{2028}\x{2029}\x{205f}\x{3000}]*$/uD', $request['password'])) {
                throw new InvalidArgumentException('Password is required for new accounts');
            }
            $account = $this->accountMapper->toEntity($request);
            $account->password_hash = $this->passwordEncoder->encode($request['password']);
            $account->role()->associate($role);
            $account->is_active = 1;
            $saved = $this->accountRepository->save($account);
            $attributes = ['account_id' => $saved->account_id,
                'full_name' => $request['fullName'] ?? (mb_strtoupper($role->role_name) === 'ADMIN' ? 'Quản trị viên' : 'Chưa cập nhật'),
                'is_active' => 1];
            $licensed = $attributes + ['license_num' => 'PENDING-'.$saved->account_id];
            // Patient profiles are managed separately from staff profiles.
            match (mb_strtoupper($role->role_name)) {
                'DOCTOR' => $this->doctorRepository->save(new Doctor($licensed)),
                'RECEPTIONIST' => $this->receptionistRepository->save(new Receptionist($attributes)),
                'PHARMACIST' => $this->pharmacistRepository->save(new Pharmacist($licensed)),
                'TECHNICIAN' => $this->technicianRepository->save(new Technician($attributes)),
                'ACCOUNTANT' => $this->accountantRepository->save(new Accountant($attributes)),
                'ADMIN' => $this->administratorRepository->save(new Administrator($attributes)),
                default => null,
            };

            return $this->accountMapper->toResponse($saved);
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $account = $this->findOrThrow($id);
            if ($request['email'] !== null && $request['email'] !== $account->email) {
                if ($this->accountRepository->existsByEmail($request['email'])) {
                    throw new DuplicateResourceException('Email already exists: '.$request['email']);
                }
                $this->accountMapper->updateEntityFromRequest($request, $account);
            }
            if ($request['roleId'] !== null && $request['roleId'] !== $account->role_id) {
                $role = $this->roleRepository->findById($request['roleId'])
                    ?? throw new ResourceNotFoundException('Role not found: '.$request['roleId']);
                // Changing a role leaves existing profiles unchanged.
                $account->role()->associate($role);
            }

            return $this->accountMapper->toResponse($this->accountRepository->save($account));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id): void {
            $account = $this->findOrThrow($id);
            $account->is_active = 0;
            $this->accountRepository->save($account);
            // Disable linked doctor and patient profiles; retain other staff profiles.
            $doctor = $this->doctorRepository->findByAccountId($id);
            if ($doctor !== null) {
                $doctor->is_active = 0;
                $this->doctorRepository->save($doctor);
            }
            $patient = $this->patientRepository->findByAccountId($id);
            if ($patient !== null) {
                $patient->is_active = 0;
                $this->patientRepository->save($patient);
            }
        });
    }

    public function getMe(?string $email): array
    {
        // A token without an email has no matching account.
        $account = $this->accountRepository->findByEmailAndIsActive($email, 1)
            ?? throw new ResourceNotFoundException('Account not found: '.($email ?? 'null'));

        return $this->accountMapper->toResponse($account);
    }

    private function findOrThrow(int $id): Account
    {
        $account = $this->accountRepository->findById($id);
        if ($account === null || $account->is_active !== 1) {
            throw new ResourceNotFoundException('Account not found: '.$id);
        }

        return $account;
    }
}
