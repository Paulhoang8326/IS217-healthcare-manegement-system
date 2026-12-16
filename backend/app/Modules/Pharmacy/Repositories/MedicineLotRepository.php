<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\MedicineLot;
use Illuminate\Database\Eloquent\Collection;

class MedicineLotRepository
{
    /** @return Collection<int, MedicineLot> */
    public function findAllByIsActiveOrderByExpiryDateAsc(int $isActive): Collection
    {
        return MedicineLot::with('medicine')
            ->where('is_active', $isActive)
            ->orderBy('expiry_date', 'asc')
            ->get();
    }

    /** @return Collection<int, MedicineLot> */
    public function findAllByMedicine_MedicineIdAndIsActiveOrderByExpiryDateAsc(int $medicineId, int $isActive): Collection
    {
        return MedicineLot::with('medicine')
            ->where('medicine_id', $medicineId)
            ->where('is_active', $isActive)
            ->orderBy('expiry_date', 'asc')
            ->get();
    }

    public function findByMedicineLotIdAndIsActive(int $medicineLotId, int $isActive): ?MedicineLot
    {
        return MedicineLot::with('medicine')
            ->where('medicine_lot_id', $medicineLotId)
            ->where('is_active', $isActive)
            ->first();
    }

    public function existsByMedicine_MedicineIdAndLotNumberIgnoreCase(int $medicineId, string $lotNumber): bool
    {
        return MedicineLot::where('medicine_id', $medicineId)
            ->whereRaw('UPPER(lot_number) = UPPER(?)', [$lotNumber])
            ->exists();
    }

    public function existsByMedicine_MedicineIdAndLotNumberIgnoreCaseAndMedicineLotIdNot(
        int $medicineId,
        string $lotNumber,
        int $medicineLotId,
    ): bool {
        return MedicineLot::where('medicine_id', $medicineId)
            ->whereRaw('UPPER(lot_number) = UPPER(?)', [$lotNumber])
            ->where('medicine_lot_id', '<>', $medicineLotId)
            ->exists();
    }

    /** @return Collection<int, MedicineLot> */
    public function findAllByMedicineIdAndIsActiveForUpdate(int $medicineId, int $isActive): Collection
    {
        return MedicineLot::where('medicine_id', $medicineId)
            ->where('is_active', $isActive)
            ->lockForUpdate()
            ->get();
    }

    public function save(MedicineLot $medicineLot): MedicineLot
    {
        $medicineLot->save();

        return $medicineLot;
    }
}
