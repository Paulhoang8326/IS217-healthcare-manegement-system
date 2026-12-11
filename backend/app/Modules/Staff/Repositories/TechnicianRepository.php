<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Technician;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class TechnicianRepository
{
    /** @return array{Collection<int, Technician>, int} */
    public function findAll(SpringPage $page): array
    {
        return StaffPage::select(Technician::query(), $page, [
            'technicianId' => 'technician.technician_id',
            'isActive' => 'technician.is_active',
            'fullName' => 'technician.full_name',
            'qualification' => 'technician.qualification',
            'specialtyArea' => 'technician.specialty_area',
            'licenseNum' => 'technician.license_num',
            'identityNum' => 'technician.identity_num',
            'gender' => 'technician.gender',
            'phone' => 'technician.phone',
            'address' => 'technician.address',
            'dateOfBirth' => 'technician.date_of_birth',
            'hireDate' => 'technician.hire_date',
            'experience' => 'technician.experience',
        ], ['technician.full_name', 'technician.qualification', 'technician.specialty_area', 'technician.license_num', 'technician.identity_num', 'technician.gender', 'technician.phone', 'technician.address']);
    }

    public function findById(int $id): ?Technician
    {
        return Technician::find($id);
    }

    public function findByAccount_Email(?string $email): ?Technician
    {
        return Technician::whereHas('account', fn (Builder $account) => $account->where('email', $email))->first();
    }

    public function existsByIdentityNumAndTechnicianIdNot(string $identityNum, int $id): bool
    {
        return Technician::where('identity_num', $identityNum)->where('technician_id', '<>', $id)->exists();
    }

    public function save(Technician $profile): Technician
    {
        $profile->save();

        return $profile;
    }
}
