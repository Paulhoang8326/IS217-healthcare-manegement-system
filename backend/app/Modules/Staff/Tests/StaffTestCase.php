<?php

namespace App\Modules\Staff\Tests;

use App\Models\Account;
use App\Models\Role;
use App\Shared\Auth\JwtServiceImpl;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use RuntimeException;
use Tests\TestCase;

abstract class StaffTestCase extends TestCase
{
    use DatabaseMigrations;

    protected const CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    protected const PARSE = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('Staff integration tests require the dedicated healthcare_test MySQL database');
        }
        parent::setUp();
        config(['jwt.secret' => 'staff-test-secret', 'jwt.access-token-expiration-ms' => 60000]);
    }

    protected function account(string $role, string $label, int $active = 1): Account
    {
        return Account::create([
            'email' => $label.'@staff.test',
            'role_id' => Role::firstOrCreate(['role_name' => $role])->role_id,
            'is_active' => $active,
        ]);
    }

    protected function auth(Account $account): array
    {
        return ['Authorization' => 'Bearer '.app(JwtServiceImpl::class)->generateToken(
            $account->account_id,
            $account->email,
            $account->role->role_name,
        )];
    }
}
