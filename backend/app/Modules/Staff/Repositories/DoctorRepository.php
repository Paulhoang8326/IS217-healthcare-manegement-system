<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Doctor;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use RuntimeException;

class DoctorRepository
{
    /** @return array{Collection<int, Doctor>, int} */
    public function findAll(SpringPage $page): array
    {
        return StaffPage::select(Doctor::with(['account', 'specialty']), $page, [
            'doctorId' => 'doctor.doctor_id',
            'isActive' => 'doctor.is_active',
            'fullName' => 'doctor.full_name',
            'licenseNum' => 'doctor.license_num',
            'identityNum' => 'doctor.identity_num',
            'qualification' => 'doctor.qualification',
            'specialization' => 'doctor.specialization',
            'gender' => 'doctor.gender',
            'phone' => 'doctor.phone',
            'address' => 'doctor.address',
            'dateOfBirth' => 'doctor.date_of_birth',
            'hireDate' => 'doctor.hire_date',
            'experience' => 'doctor.experience',
        ], ['doctor.full_name', 'doctor.license_num', 'doctor.identity_num', 'doctor.qualification', 'doctor.specialization', 'doctor.gender', 'doctor.phone', 'doctor.address', 'doctor.experience']);
    }

    public function findById(int $id): ?Doctor
    {
        return Doctor::find($id);
    }

    public function findByAccount_Email(?string $email): ?Doctor
    {
        return Doctor::whereHas('account', fn (Builder $account) => $account->where('email', $email))->first();
    }

    public function existsByIdentityNumAndDoctorIdNot(string $identityNum, int $id): bool
    {
        return Doctor::where('identity_num', $identityNum)->where('doctor_id', '<>', $id)->exists();
    }

    public function existsByAccount_AccountId(int $accountId): bool
    {
        return Doctor::where('account_id', $accountId)->exists();
    }

    public function existsByIdentityNum(string $identityNum): bool
    {
        return Doctor::where('identity_num', $identityNum)->exists();
    }

    public function findByAccount_AccountId(int $accountId): ?Doctor
    {
        return Doctor::where('account_id', $accountId)->first();
    }

    public function existsByLicenseNum(string $licenseNum): bool
    {
        return Doctor::where('license_num', $licenseNum)->exists();
    }

    public function existsByLicenseNumAndDoctorIdNot(string $licenseNum, int $id): bool
    {
        return Doctor::where('license_num', $licenseNum)->where('doctor_id', '<>', $id)->exists();
    }

    public function save(Doctor $profile): Doctor
    {
        try {
            $profile->save();
        } catch (QueryException $exception) {
            // QUIRK-NEW: Java's ORA-12899 reaches the generic 500 handler, not the constraint 400 handler.
            if ((int) ($exception->errorInfo[1] ?? 0) === 1406) {
                throw new RuntimeException((string) ($exception->errorInfo[2] ?? $exception->getMessage()), previous: $exception);
            }
            throw $exception;
        }

        return $profile;
    }
}
