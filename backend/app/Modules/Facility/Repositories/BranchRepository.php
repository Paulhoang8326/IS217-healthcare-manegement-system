<?php

namespace App\Modules\Facility\Repositories;

use App\Models\Branch;
use Illuminate\Database\Eloquent\Collection;

class BranchRepository
{
    /** @return Collection<int, Branch> */
    public function findAll(): Collection
    {
        return Branch::all();
    }

    public function findById(int $id): ?Branch
    {
        return Branch::find($id);
    }

    public function existsByBranchName(?string $branchName): bool
    {
        return Branch::where('branch_name', $branchName)->exists();
    }

    public function existsByBranchNameAndBranchIdNot(?string $branchName, int $branchId): bool
    {
        return Branch::where('branch_name', $branchName)->where('branch_id', '<>', $branchId)->exists();
    }

    public function save(Branch $branch): Branch
    {
        $branch->save();

        return $branch;
    }

    public function deleteById(int $id): void
    {
        Branch::find($id)?->delete();
    }
}
