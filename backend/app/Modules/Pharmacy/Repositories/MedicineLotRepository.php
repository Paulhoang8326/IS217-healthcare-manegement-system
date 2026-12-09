<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\MedicineLot;
use Illuminate\Database\Eloquent\Collection;

class MedicineLotRepository
{
    /** @return Collection<int, MedicineLot> */
    public function findAllByMedicineIdAndIsActiveForUpdate(int $medicineId, int $isActive): Collection
    {
        return MedicineLot::where('medicine_id', $medicineId)
            ->where('is_active', $isActive)
            ->lockForUpdate()
            ->get();
    }
}
