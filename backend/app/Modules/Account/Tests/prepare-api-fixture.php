<?php

// Generate a temporary Postman environment for the isolated API test database.
use App\Models\Account;
use App\Models\Role;
use App\Modules\Account\Services\BcryptPasswordEncoder;
use App\Shared\Auth\JwtServiceImpl;
use Firebase\JWT\JWT;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;

require dirname(__DIR__, 4).'/vendor/autoload.php';
$app = require dirname(__DIR__, 4).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (DB::connection()->getDriverName() !== 'mysql' || DB::connection()->getDatabaseName() !== 'healthcare_test') {
    throw new RuntimeException('API fixtures require the dedicated healthcare_test MySQL database');
}
if (! is_string(config('jwt.secret')) || config('jwt.secret') === '') {
    throw new RuntimeException('Configure JWT_SECRET before preparing API tests');
}
config(['jwt.access-token-expiration-ms' => 3600000]);

$values = DB::transaction(function (): array {
    $ids = Account::where('email', 'like', '%@issue30.contract.test')->pluck('account_id');
    foreach (['doctor', 'patient', 'receptionist', 'pharmacist', 'technician', 'accountant', 'administrator'] as $table) {
        DB::table($table)->whereIn('account_id', $ids)->delete();
    }
    Account::whereIn('account_id', $ids)->delete();
    if (Account::where('email', '<>', 'admin@gmail.com')->exists()) {
        throw new RuntimeException('API tests require an isolated database without other account fixtures');
    }
    foreach (['ADMIN', 'DOCTOR', 'PATIENT', 'RECEPTIONIST', 'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT', 'NURSE', 'OTHER'] as $name) {
        Role::firstOrCreate(['role_name' => $name]);
    }
    Account::firstOrCreate(['email' => 'admin@gmail.com'], [
        'role_id' => Role::where('role_name', 'ADMIN')->value('role_id'),
        'password_hash' => app(BcryptPasswordEncoder::class)->encode('FixtureAdmin1'),
    ]);
    $admin = Account::create([
        'email' => 'admin@issue30.contract.test',
        'role_id' => Role::where('role_name', 'ADMIN')->value('role_id'),
        'google_id' => 'issue30-fixture-google',
    ]);
    $jwt = app(JwtServiceImpl::class);
    $values = [
        ['key' => 'baseUrl', 'value' => getenv('ACCOUNT_API_BASE_URL') ?: 'http://127.0.0.1:8000'],
        ['key' => 'adminAccountId', 'value' => $admin->account_id],
        ['key' => 'adminToken', 'value' => $jwt->generateToken($admin->account_id, $admin->email, 'ADMIN')],
        ['key' => 'missingSubjectToken', 'value' => JWT::encode([
            'accountId' => 999999, 'roleName' => 'PATIENT', 'exp' => time() + 3600,
        ], hash('sha256', config('jwt.secret'), true), 'HS256')],
    ];
    foreach (Role::all() as $role) {
        $email = $role->role_name === 'ADMIN' ? $admin->email : 'caller-'.$role->role_name.'@issue30.contract.test';
        $values[] = ['key' => $role->role_name.'RoleId', 'value' => $role->role_id];
        $values[] = ['key' => $role->role_name.'Token', 'value' => $jwt->generateToken(
            $role->role_name === 'ADMIN' ? $admin->account_id : 999999, $email, $role->role_name,
        )];
    }

    return $values;
});
echo json_encode(['name' => 'Account API tests', 'values' => $values], JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT).PHP_EOL;
