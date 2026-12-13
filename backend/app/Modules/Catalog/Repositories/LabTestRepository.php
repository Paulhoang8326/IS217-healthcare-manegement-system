<?php

namespace App\Modules\Catalog\Repositories;

use App\Models\LabTest;
use Illuminate\Database\Eloquent\Collection;

class LabTestRepository
{
    /** @return Collection<int, LabTest> */
    public function findAllByIsActiveOrderByLabTestNameAsc(int $isActive): Collection
    {
        return LabTest::where('is_active', $isActive)
            ->orderBy('lab_test_name', 'asc')
            ->get();
    }

    public function findByLabTestIdAndIsActive(int $labTestId, int $isActive): ?LabTest
    {
        return LabTest::where('lab_test_id', $labTestId)
            ->where('is_active', $isActive)
            ->first();
    }

    public function existsByLabTestNameIgnoreCase(string $labTestName): bool
    {
        return LabTest::whereRaw('UPPER(lab_test_name) = UPPER(?)', [$labTestName])->exists();
    }

    public function existsByLabTestNameIgnoreCaseAndLabTestIdNot(string $labTestName, int $labTestId): bool
    {
        return LabTest::whereRaw('UPPER(lab_test_name) = UPPER(?)', [$labTestName])
            ->where('lab_test_id', '<>', $labTestId)
            ->exists();
    }

    public function save(LabTest $labTest): LabTest
    {
        $labTest->save();

        return $labTest;
    }
}
