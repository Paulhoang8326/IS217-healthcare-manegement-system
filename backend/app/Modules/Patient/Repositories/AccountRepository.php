<?php

namespace App\Modules\Patient\Repositories;

use App\Models\Account;

class AccountRepository
{
    public function findById(int $id): ?Account
    {
        return Account::find($id);
    }
}
