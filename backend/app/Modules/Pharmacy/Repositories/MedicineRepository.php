<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\Medicine;
use Illuminate\Database\Eloquent\Collection;

class MedicineRepository
{
    /** @return Collection<int, Medicine> */
    public function findAllByIsActiveOrderByMedicineNameAsc(int $isActive): Collection
    {
        return Medicine::where('is_active', $isActive)
            ->orderBy('medicine_name', 'asc')
            ->get();
    }

    public function findByMedicineIdAndIsActive(int $medicineId, int $isActive): ?Medicine
    {
        return Medicine::where('medicine_id', $medicineId)
            ->where('is_active', $isActive)
            ->first();
    }

    public function existsByMedicineNameIgnoreCase(string $medicineName): bool
    {
        return Medicine::whereRaw('UPPER(medicine_name) = UPPER(?)', [$medicineName])->exists();
    }

    public function existsByMedicineNameIgnoreCaseAndMedicineIdNot(string $medicineName, int $medicineId): bool
    {
        return Medicine::whereRaw('UPPER(medicine_name) = UPPER(?)', [$medicineName])
            ->where('medicine_id', '<>', $medicineId)
            ->exists();
    }

    public function save(Medicine $medicine): Medicine
    {
        $medicine->save();

        return $medicine;
    }
}
