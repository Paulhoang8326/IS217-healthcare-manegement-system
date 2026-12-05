<?php

namespace App\Modules\Auth\Repositories;

use App\Models\Account;
use App\Modules\Auth\Services\OracleStorage;

class AccountRepository
{
    public function existsByEmail(?string $email): bool
    {
        return Account::where('email', $email)->exists();
    }

    public function findByEmail(?string $email): ?Account
    {
        return Account::where('email', $email)->first();
    }

    public function findByGoogleId(?string $googleId): ?Account
    {
        return Account::where('google_id', $googleId)->first();
    }

    public function findByEmailAndIsActive(?string $email, int $active): ?Account
    {
        return Account::where('email', $email)->where('is_active', $active)->first();
    }

    public function save(Account $account): Account
    {
        // QUIRK-NEW: V1__create_tables.sql:41 and V19__add_google_auth_support.sql:3
        // use VARCHAR2(255 BYTE); preserve the Oracle storage error and rollback.
        OracleStorage::assertByteLengths('ACCOUNT', $account->getAttributes(), ['email' => 255, 'google_id' => 255],
            $account->exists
                ? 'update account set email=?,google_id=?,is_active=?,password_hash=?,role_id=? where account_id=?'
                : 'insert into account (email,google_id,is_active,password_hash,role_id,account_id) values (?,?,?,?,?,default)');
        $account->save();

        return $account;
    }
}
