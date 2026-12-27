<?php

// Deploy-only bootstrap. Never target the Azure database.
require '/app/backend/vendor/autoload.php';
$app = require '/app/backend/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
// Fail closed if the console exception handler would otherwise return successfully.
set_exception_handler(static function (Throwable $e): void {
    $detail = '';
    for ($cause = $e; $cause; $cause = $cause->getPrevious()) {
        if ($cause instanceof PDOException) {
            $detail = ' driver='.(int) ($cause->errorInfo[1] ?? $cause->getCode());
            foreach (['certificate verify failed', 'Access denied', 'Unknown database', 'timed out', 'Connection refused', 'getaddrinfo', 'SSL', 'secure transport', 'IP address', 'syntax error', 'Unknown system variable'] as $label) {
                if (stripos($cause->getMessage(), $label) !== false) {
                    $detail .= ' '.$label;
                    break;
                }
            }
        }
    }
    fwrite(STDERR, "Render demo initialization failed: ".get_class($e).$detail.PHP_EOL);
    exit(1);
});

if (getenv('HMS_RENDER_DEMO') !== '1' || config('database.default') !== 'mysql') {
    throw new RuntimeException('Expected isolated Render demo MySQL');
}

$token = (string) getenv('HMS_DEMO_DB_TOKEN');
if (strlen($token) < 32 || strlen((string) getenv('HMS_DEMO_PASSWORD')) < 16) {
    throw new RuntimeException('Missing strong demo credentials');
}
$connection = DB::connection();
$cipher = $connection->selectOne("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
if (empty($cipher->Value)) {
    throw new RuntimeException('MySQL TLS is required');
}
$marker = 'hms_render_demo_identity';
$identity = hash('sha256', $token);
if (($argv[1] ?? '') === 'guard') {
    if (!$connection->getSchemaBuilder()->hasTable($marker)) {
        $count = $connection->selectOne('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()');
        if ((int) $count->n !== 0) {
            throw new RuntimeException('Refusing to migrate a nonempty, unbound database');
        }
        $connection->getSchemaBuilder()->create($marker, function ($table) {
            $table->string('identity', 64)->primary();
            $table->boolean('seeded')->default(false);
        });
        DB::table($marker)->insert(['identity' => $identity]);
    }
    if (!DB::table($marker)->where('identity', $identity)->exists()) {
        throw new RuntimeException('Database belongs to another deployment');
    }
    exit(0);
}
if (($argv[1] ?? '') !== 'seed') {
    throw new RuntimeException('Unknown bootstrap action');
}
DB::transaction(function () use ($marker, $identity, $app) {
    $record = DB::table($marker)->where('identity', $identity)->lockForUpdate()->first();
    if (!$record) {
        throw new RuntimeException('Database identity mismatch');
    }
    if ($record->seeded) {
        return;
    }
    if (DB::table('role')->exists() || DB::table('account')->exists()) {
        throw new RuntimeException('Refusing to seed existing accounts or roles');
    }
    foreach ([
        'RoleSeeder', 'MedicineSeeder', 'BranchSeeder', 'SpecialtySeeder',
        'RoomSeeder', 'ConsultationFeeSeeder', 'DemoAccountSeeder',
    ] as $name) {
        $app->make('Database\\Seeders\\'.$name)->run();
    }
    // Replace the bundled demo hash before the transaction commits.
    DB::table('account')->where('email', 'like', '%.demo@healthcare.test')
        ->update(['password_hash' => Hash::make((string) getenv('HMS_DEMO_PASSWORD'))]);
    DB::table($marker)->where('identity', $identity)->update(['seeded' => true]);
});
