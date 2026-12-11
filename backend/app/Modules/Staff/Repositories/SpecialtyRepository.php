<?php

namespace App\Modules\Staff\Repositories;

use App\Models\Specialty;

class SpecialtyRepository
{
    public function findById(int $id): ?Specialty
    {
        return Specialty::find($id);
    }
}
