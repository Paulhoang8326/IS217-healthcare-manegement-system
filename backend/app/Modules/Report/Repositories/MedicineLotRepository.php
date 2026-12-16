<?php

namespace App\Modules\Report\Repositories;

use App\Models\MedicineLot;
use Illuminate\Database\Eloquent\Collection;

class MedicineLotRepository
{
    /** @return Collection<int, MedicineLot> */
    public function findAllByImportDateBetween(string $startDate, string $endDate): Collection
    {
        return MedicineLot::query()->whereBetween('import_date', [$startDate, $endDate])->get();
    }
}
