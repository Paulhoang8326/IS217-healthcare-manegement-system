<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Pharmacist;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class PharmacistRepository
{
    /** @return array{Collection<int, Pharmacist>, int} */
    public function findAll(SpringPage $page): array
    {
        return StaffPage::select(Pharmacist::query(), $page, [
            'pharmacistId' => 'pharmacist.pharmacist_id',
            'isActive' => 'pharmacist.is_active',
            'fullName' => 'pharmacist.full_name',
            'qualification' => 'pharmacist.qualification',
            'licenseNum' => 'pharmacist.license_num',
            'identityNum' => 'pharmacist.identity_num',
            'gender' => 'pharmacist.gender',
            'phone' => 'pharmacist.phone',
            'address' => 'pharmacist.address',
            'dateOfBirth' => 'pharmacist.date_of_birth',
            'hireDate' => 'pharmacist.hire_date',
            'experience' => 'pharmacist.experience',
        ], ['pharmacist.full_name', 'pharmacist.qualification', 'pharmacist.license_num', 'pharmacist.identity_num', 'pharmacist.gender', 'pharmacist.phone', 'pharmacist.address']);
    }

    public function findById(int $id): ?Pharmacist
    {
        return Pharmacist::find($id);
    }

    public function findByAccount_Email(?string $email): ?Pharmacist
    {
        return Pharmacist::whereHas('account', fn (Builder $account) => $account->where('email', $email))->first();
    }

    public function existsByIdentityNumAndPharmacistIdNot(string $identityNum, int $id): bool
    {
        return Pharmacist::where('identity_num', $identityNum)->where('pharmacist_id', '<>', $id)->exists();
    }

    public function existsByLicenseNumAndPharmacistIdNot(string $licenseNum, int $id): bool
    {
        return Pharmacist::where('license_num', $licenseNum)->where('pharmacist_id', '<>', $id)->exists();
    }

    public function save(Pharmacist $profile): Pharmacist
    {
        $profile->save();

        return $profile;
    }
}
