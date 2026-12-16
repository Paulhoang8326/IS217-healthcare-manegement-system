<?php

namespace App\Modules\Admission\Repositories;

use App\Models\Bed;

class BedRepository
{
    public function findById(int $id): ?Bed
    {
        return Bed::find($id);
    }

    public function save(Bed $bed): void
    {
        $bed->save();
    }
}
