<?php

namespace App\Modules\Catalog\Repositories;

use App\Models\Specialty;
use Illuminate\Database\Eloquent\Collection;

class SpecialtyRepository
{
    /** @return Collection<int, Specialty> */
    public function findAllByOrderBySpecialtyNameAsc(): Collection
    {
        return Specialty::orderBy('specialty_name', 'asc')->get();
    }

    public function findById(int $specialtyId): ?Specialty
    {
        return Specialty::find($specialtyId);
    }

    public function existsBySpecialtyCodeIgnoreCase(string $specialtyCode): bool
    {
        return Specialty::whereRaw('UPPER(specialty_code) = UPPER(?)', [$specialtyCode])->exists();
    }

    public function existsBySpecialtyCodeIgnoreCaseAndSpecialtyIdNot(string $specialtyCode, int $specialtyId): bool
    {
        return Specialty::whereRaw('UPPER(specialty_code) = UPPER(?)', [$specialtyCode])
            ->where('specialty_id', '<>', $specialtyId)
            ->exists();
    }

    public function existsBySpecialtyNameIgnoreCase(string $specialtyName): bool
    {
        return Specialty::whereRaw('UPPER(specialty_name) = UPPER(?)', [$specialtyName])->exists();
    }

    public function existsBySpecialtyNameIgnoreCaseAndSpecialtyIdNot(string $specialtyName, int $specialtyId): bool
    {
        return Specialty::whereRaw('UPPER(specialty_name) = UPPER(?)', [$specialtyName])
            ->where('specialty_id', '<>', $specialtyId)
            ->exists();
    }

    public function save(Specialty $specialty): Specialty
    {
        $specialty->save();

        return $specialty;
    }
}
