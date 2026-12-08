<?php

namespace App\Modules\LabTestRequest\Repositories;

use App\Models\LabTest;
use InvalidArgumentException;

class LabTestRepository
{
    public function findById(?int $id): ?LabTest
    {
        // QUIRK-NEW: Java's List<Long> allows a null element until the repository lookup.
        if ($id === null) {
            throw new InvalidArgumentException('The given id must not be null');
        }

        return LabTest::find($id);
    }
}
