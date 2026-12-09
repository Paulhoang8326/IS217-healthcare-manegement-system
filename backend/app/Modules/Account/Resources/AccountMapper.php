<?php

namespace App\Modules\Account\Resources;

use App\Models\Account;
use App\Modules\Account\Repositories\AccountantRepository;
use App\Modules\Account\Repositories\DoctorRepository;
use App\Modules\Account\Repositories\PatientRepository;
use App\Modules\Account\Repositories\PharmacistRepository;
use App\Modules\Account\Repositories\ReceptionistRepository;
use App\Modules\Account\Repositories\TechnicianRepository;

class AccountMapper
{
    public function __construct(
        private DoctorRepository $doctorRepository,
        private PatientRepository $patientRepository,
        private ReceptionistRepository $receptionistRepository,
        private PharmacistRepository $pharmacistRepository,
        private TechnicianRepository $technicianRepository,
        private AccountantRepository $accountantRepository,
    ) {}

    public function toEntity(array $request): Account
    {
        return new Account(['email' => $request['email']]);
    }

    public function toResponse(Account $entity): array
    {
        $role = $entity->role;
        // Resolve supported profiles by their exact role name.
        $actor = match ($role?->role_name) {
            'DOCTOR' => $this->doctorRepository->findByAccountId($entity->account_id),
            'PATIENT' => $this->patientRepository->findByAccountId($entity->account_id),
            'RECEPTIONIST' => $this->receptionistRepository->findByAccountId($entity->account_id),
            'PHARMACIST' => $this->pharmacistRepository->findByAccountId($entity->account_id),
            'TECHNICIAN' => $this->technicianRepository->findByAccountId($entity->account_id),
            'ACCOUNTANT' => $this->accountantRepository->findByAccountId($entity->account_id),
            default => null,
        };

        return [
            'accountId' => $entity->account_id, 'email' => $entity->email,
            'roleId' => $role?->role_id, 'roleName' => $role?->role_name,
            'isActive' => $entity->is_active,
            'fullName' => $role === null ? null : ($actor->full_name ?? 'Chưa cập nhật'),
            'actorId' => $actor?->getKey(),
        ];
    }

    public function updateEntityFromRequest(array $request, Account $entity): void
    {
        // Passwords and profile names are managed separately from account updates.
        if ($request['email'] !== null) {
            $entity->email = $request['email'];
        }
    }
}
