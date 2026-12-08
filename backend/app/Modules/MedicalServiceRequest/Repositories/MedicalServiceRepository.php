<?php

namespace App\Modules\MedicalServiceRequest\Repositories;

use App\Models\MedicalService;
use InvalidArgumentException;

class MedicalServiceRepository
{
    public function findById(?int $id): ?MedicalService
    {
        // QUIRK-NEW: Null List<Long> elements are rejected at repository lookup, not DTO validation.
        if ($id === null) {
            throw new InvalidArgumentException('The given id must not be null');
        }

        return MedicalService::find($id);
    }
}
