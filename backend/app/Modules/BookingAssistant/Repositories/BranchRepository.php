<?php

namespace App\Modules\BookingAssistant\Repositories;

use App\Models\Branch;

class BranchRepository
{
    /** @return array<int, string> */
    public function names(): array
    {
        return Branch::orderBy('branch_name')->pluck('branch_name', 'branch_id')->all();
    }
}
