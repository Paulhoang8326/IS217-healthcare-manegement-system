<?php

use App\Models\Account;
use App\Models\Role;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
if (config('database.connections.mysql.database') !== 'healthcare_test' || ! app()->environment('testing')) {
    throw new RuntimeException('Dedicated Auth contract MySQL database required');
}
function authContractFixture(string $action, ?string $fixturePath): string
{
    if ($action === 'seed') {
        // Shared tests may replace tables without clearing migration history.
        // Reject that stale schema instead of capturing false application mismatches.
        foreach (['account' => ['email', 'google_id'], 'role' => ['role_name']] as $table => $columns) {
            foreach ($columns as $column) {
                $metadata = DB::selectOne('SELECT COLLATION_NAME AS column_collation FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
                    ['healthcare_test', $table, $column]);
                if (($metadata->column_collation ?? null) !== 'utf8mb4_0900_bin') {
                    throw new RuntimeException('Contract schema requires migrated utf8mb4_0900_bin: '.$table.'.'.$column
                        .'; recreate only the dedicated healthcare_test schema after Shared suites.');
                }
            }
        }
        DB::table('patient')->whereIn('account_id', fn ($query) => $query->select('account_id')->from('account')->where('email', 'like', '%@auth29.test')->orWhere('email', 'like', '%.auth29.test'))->delete();
        DB::table('account')->where('email', 'like', '%@auth29.test')->orWhere('email', 'like', '%.auth29.test')->delete();
        DB::table('role')->where('role_name', 'AUTH29_PATIENT')->update(['role_name' => 'PATIENT']);
        $fixture = json_decode(file_get_contents($fixturePath), true, flags: JSON_THROW_ON_ERROR);
        foreach ($fixture['accounts'] as $row) {
            $role = Role::firstOrCreate(['role_name' => $row['role']]);
            // IDs are trusted fixture data; normal mass assignment intentionally excludes account_id.
            Account::forceCreate(['account_id' => $row['id'], 'email' => $row['email'], 'password_hash' => $row['passwordHash'],
                'google_id' => $row['googleId'], 'role_id' => $role->role_id, 'is_active' => $row['active']]);
        }
    } elseif ($action === 'bcrypt-import') {
        $transfer = json_decode(file_get_contents(dirname($fixturePath).'/bcrypt-transfer.json'), true, flags: JSON_THROW_ON_ERROR);
        if (($transfer['email'] ?? null) !== 'active@auth29.test'
            || ! is_string($transfer['passwordHash'] ?? null)
            || ! preg_match('~\A\$2a\$10\$[./0-9A-Za-z]{53}\z~', $transfer['passwordHash'])) {
            throw new InvalidArgumentException('Only the active BCrypt test fixture may be updated');
        }
        if (DB::table('account')->where('email', $transfer['email'])->where('is_active', 1)
            ->update(['password_hash' => $transfer['passwordHash']]) !== 1) {
            throw new RuntimeException('BCrypt fixture account not found');
        }
    } elseif ($action === 'role-off' || $action === 'role-on') {
        DB::table('role')->where('role_name', $action === 'role-off' ? 'PATIENT' : 'AUTH29_PATIENT')
            ->update(['role_name' => $action === 'role-off' ? 'AUTH29_PATIENT' : 'PATIENT']);
    } elseif ($action !== 'snapshot') {
        throw new InvalidArgumentException('Unsupported fixture action');
    }
    $rows = DB::table('account as a')->join('role as r', 'r.role_id', '=', 'a.role_id')
        ->leftJoin('patient as p', 'p.account_id', '=', 'a.account_id')->where('a.email', 'like', '%@auth29.test')->orWhere('a.email', 'like', '%.auth29.test')->orderBy('a.email')
        ->get(['a.account_id as id', 'a.email', 'a.password_hash as passwordHash', 'a.google_id as googleId', 'a.is_active as active',
            'r.role_name as role', 'p.full_name as patientName', 'p.is_active as patientActive']);

    return json_encode($rows, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
}

if ($argv[1] === 'serve') {
    while (($line = fgets(STDIN)) !== false) {
        echo authContractFixture(trim($line), $argv[2] ?? null).PHP_EOL;
        fflush(STDOUT);
    }
} else {
    echo authContractFixture($argv[1], $argv[2] ?? null).PHP_EOL;
}
