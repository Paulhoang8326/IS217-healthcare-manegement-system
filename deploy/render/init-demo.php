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
if (($argv[1] ?? '') === 'shifts') {
    if (!DB::table($marker)->where('identity', $identity)->where('seeded', true)->exists()) {
        throw new RuntimeException('Unverified demo');
    }
    $doctor = DB::table('doctor')->join('account', 'doctor.account_id', '=', 'account.account_id')
        ->where('account.email', 'doctor.demo@healthcare.test')->first(['doctor_id', 'specialty_id']);
    $room = DB::table('room')->where('room_code', 'TD-101')->first();
    if (!$room || !$doctor || ($doctor->specialty_id && $doctor->specialty_id != $room->specialty_id)) {
        throw new RuntimeException('Incompatible demo doctor or room');
    }
    DB::transaction(function () use ($doctor, $room, $marker, $identity) {
        DB::table($marker)->where('identity', $identity)->lockForUpdate()->firstOrFail();
        DB::table('doctor')->where('doctor_id', $doctor->doctor_id)->whereNull('specialty_id')
            ->update(['specialty_id' => $room->specialty_id]);
        $today = now('Asia/Ho_Chi_Minh')->startOfDay();
        $added = 0;
        for ($i = 1; $i <= 7; $i++) {
            $day = $today->copy()->addDays($i);
            if ($day->isSunday()) continue;
            $slot = ['schedule_date' => $day->toDateString(), 'shift' => 'MORNING'];
            if (DB::table('doctor_schedule')->where($slot)->where(fn ($q) =>
                $q->where('doctor_id', $doctor->doctor_id)->orWhere('room_id', $room->room_id))->exists()) continue;
            DB::table('doctor_schedule')->insert($slot + [
                'room_id' => $room->room_id, 'doctor_id' => $doctor->doctor_id,
                'max_capacity' => 20, 'note' => 'HMS Render demo',
            ]);
            $added++;
        }
        echo "Demo morning shifts added: $added\n";
    });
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


// A separate demo patient keeps chatbot tests independent of the paid SePay booking.
DB::transaction(function () use ($marker, $identity) {
    DB::table($marker)->where('identity', $identity)->where('seeded', true)->lockForUpdate()->firstOrFail();
    $email = 'chatbot.demo@healthcare.test';
    if (DB::table('account')->where('email', $email)->exists()) {
        return;
    }
    $account = \App\Models\Account::create([
        'email' => $email,
        'password_hash' => Hash::make((string) getenv('HMS_DEMO_PASSWORD')),
        'role_id' => \App\Models\Role::where('role_name', 'PATIENT')->firstOrFail()->role_id,
        'is_active' => 1,
    ]);
    \App\Models\Patient::create([
        'account_id' => $account->account_id,
        'full_name' => 'Trần Mai Phương',
        'gender' => 'FEMALE',
        'date_of_birth' => '1995-01-01',
        'identity_num' => '000000000008',
    ]);
});


// Extend the verified demo only. Keep existing appointments and profiles intact.
DB::transaction(function () use ($marker, $identity, $app) {
    DB::table($marker)->where('identity', $identity)->where('seeded', true)->lockForUpdate()->firstOrFail();
    foreach (['THAN' => 'Thần kinh', 'XK' => 'Cơ xương khớp'] as $code => $name) {
        $spec = \App\Models\Specialty::firstOrCreate(['specialty_code' => $code], ['specialty_name' => $name]);
        \App\Models\ConsultationFee::firstOrCreate(['fee_code' => 'KB-'.$code], [
            'fee_name' => 'Khám '.$name, 'specialty' => $name,
            'specialty_id' => $spec->specialty_id, 'price' => 200000,
        ]);
    }
    $app->make(\Database\Seeders\RoomSeeder::class)->run();
    $roles = DB::table('role')->pluck('role_id', 'role_name');
    $names = ['Minh An','Hoài Anh','Gia Bảo','Ngọc Chi','Quốc Dũng','Thu Hà','Đức Huy','Lan Hương','Tuấn Kiệt','Thảo Linh'];
    $patientNames = [
        'Nguyễn Hoàng Minh', 'Trần Ngọc Anh', 'Lê Tuấn Bảo', 'Vũ Khánh Chi', 'Đỗ Quốc Dũng',
        'Phạm Thanh Hà', 'Hoàng Đức Huy', 'Võ Lan Hương', 'Đặng Tuấn Kiệt', 'Phan Thảo Linh',
    ];
    $today = now('Asia/Ho_Chi_Minh')->startOfDay();
    $rows = [];
    for ($i = 0; $i < 40; $i++) {
        $patient = $i >= 30;
        $email = sprintf('%s%02d.demo@healthcare.test', $patient ? 'patient' : 'doctor', $patient ? $i-29 : $i+1);
        $profile = [
            'full_name' => $patient ? $patientNames[$i-30] : ['Nguyễn','Trần','Lê'][intdiv($i,10)].' '.$names[$i%10],
            'gender' => $i%2 ? 'FEMALE' : 'MALE',
            'identity_num' => sprintf('000099%06d', $i+1),
            'date_of_birth' => sprintf('%d-%02d-10', 1978+$i%14, 1+$i%12),
        ];
        if (!$patient) {
            $number = 100*(1+intdiv($i%10,4))+1+($i%10)%4;
            $room = DB::table('room')->where('room_code', ['TD','Q1','BT'][intdiv($i,10)].'-'.$number)->firstOrFail();
        }
        $account = \App\Models\Account::where('email', $email)->first();
        if (!$account) {
            $account = \App\Models\Account::create([
                'email' => $email, 'password_hash' => Hash::make((string) getenv('HMS_DEMO_PASSWORD')),
                'role_id' => $roles[$patient ? 'PATIENT' : 'DOCTOR'], 'is_active' => 1,
            ]);
            $profile['account_id'] = $account->account_id;
            if ($patient) {
                \App\Models\Patient::create($profile);
            } else {
                \App\Models\Doctor::create($profile + [
                    'qualification' => 'MD', 'license_num' => sprintf('DEMO-DOC-%04d', 101+$i),
                    'specialty_id' => $room->specialty_id, 'hire_date' => '2019-03-01',
                    'experience' => (7+$i%5).' năm',
                ]);
            }
        }
        if ($patient) continue;
        $doc = DB::table('doctor')->where('account_id', $account->account_id)
            ->where('identity_num', $profile['identity_num'])->where('is_active', 1)
            ->where('specialty_id', $room->specialty_id)->first();
        if (!$doc) continue;
        $busy = DB::table('doctor_schedule')->where('schedule_date', '>', $today->toDateString())
            ->where(fn ($q) => $q->where('doctor_id', $doc->doctor_id)->orWhere('room_id', $room->room_id))
            ->get()->keyBy(fn ($v) => $v->schedule_date.'-'.$v->shift);
        for ($d = 1; $d <= 14; $d++) {
            $day = $today->copy()->addDays($d);
            if ($day->isSunday()) continue;
            $shift = ($i === 0 || ($day->dayOfYear+intdiv($i,10)+$i%10)%2) ? 'AFTERNOON' : 'MORNING';
            if (isset($busy[$day->toDateString().'-'.$shift])) continue;
            $rows[] = ['doctor_id' => $doc->doctor_id, 'room_id' => $room->room_id,
                'schedule_date' => $day->toDateString(), 'shift' => $shift,
                'max_capacity' => 20, 'note' => 'HMS Render demo'];
        }
    }
    foreach (array_chunk($rows, 80) as $chunk) DB::table('doctor_schedule')->insert($chunk);
    echo 'Render demo shifts inserted: '.count($rows).PHP_EOL;
});


// Requested staff aliases are demo-only. Gmail addresses are not verified
// identities; never provision them with Google sign-in or real mail enabled.
$staffAliases = [
    'admin' => ['ADMIN', 'administrator', 'Trần Quốc Bảo', []],
    'doctor' => ['DOCTOR', 'doctor', 'Nguyễn Minh Khang', [
        'qualification' => 'MD', 'license_num' => 'DEMO-DOC-GMAIL',
        'specialty_id' => DB::table('room')->where('room_code', 'TD-101')->value('specialty_id'),
        'experience' => '10 years',
    ]],
    'receptionist' => ['RECEPTIONIST', 'receptionist', 'Nguyễn Ngọc An', ['shift' => 'Morning']],
    'technician' => ['TECHNICIAN', 'technician', 'Lê Hoàng Nam', [
        'specialty_area' => 'Laboratory', 'license_num' => 'DEMO-TEC-GMAIL', 'experience' => 3,
    ]],
    'pharmacist' => ['PHARMACIST', 'pharmacist', 'Võ Thanh Trúc', [
        'license_num' => 'DEMO-PHA-GMAIL', 'experience' => 6,
    ]],
    'accountant' => ['ACCOUNTANT', 'accountant', 'Nguyễn Minh Anh', ['experience' => 5]],
];

$staffResults = DB::transaction(function () use ($marker, $identity, $app, $staffAliases) {
    DB::table($marker)->where('identity', $identity)->where('seeded', true)->lockForUpdate()->firstOrFail();

    if ((string) config('google.client-id') !== '' || config('mail.default') !== 'array') {
        throw new RuntimeException('Demo Gmail aliases require Google login disabled and array mailer');
    }

    // A separate, explicitly enabled rotation never resets other demo accounts.
    $staffPassword = getenv('HMS_DEMO_STAFF_PASSWORD');
    $rotate = $staffPassword !== false;
    if ($rotate && strlen($staffPassword) < 16) {
        throw new RuntimeException('Missing strong staff demo credentials');
    }
    $password = $staffPassword === false ? (string) getenv('HMS_DEMO_PASSWORD') : $staffPassword;
    $auth = $app->make(\App\Modules\Auth\Services\AuthService::class);
    $results = [];
    $index = 0;
    foreach ($staffAliases as $localPart => [$roleName, $table, $name, $fields]) {
        $email = $localPart.'@gmail.com';
        $role = \App\Models\Role::where('role_name', $roleName)->firstOrFail();
        $account = \App\Models\Account::where('email', $email)->first();
        $created = $account === null;
        if ($rotate && $created) {
            throw new RuntimeException('Cannot rotate a missing demo staff account');
        }
        if ($created) {
            $account = \App\Models\Account::create([
                'email' => $email,
                'password_hash' => Hash::make($password),
                'role_id' => $role->role_id,
                'is_active' => 1,
            ]);
            DB::table($table)->insert($fields + [
                'account_id' => $account->account_id,
                'full_name' => $name,
                'identity_num' => sprintf('000098%06d', $index + 1),
                'gender' => 'OTHER',
                'date_of_birth' => '1985-01-01',
                'hire_date' => '2020-01-01',
                'is_active' => 1,
            ]);
        }
        $index++;

        // Existing accounts are immutable unless an explicit rotation was requested
        // and the seeded synthetic profile matches exactly.
        $profileOk = $account->role_id === (int) $role->role_id
            && $account->is_active === 1
            && DB::table($table)->where('account_id', $account->account_id)->where('is_active', 1)->exists();
        if (!$profileOk) {
            if ($created || $rotate) throw new RuntimeException('Invalid demo staff profile');
            $results[] = "$email $roleName BLOCKED (existing account or profile conflict)";
            continue;
        }
        $rotated = false;
        if ($rotate) {
            $syntheticProfile = DB::table($table)->where('account_id', $account->account_id)
                ->where('identity_num', sprintf('000098%06d', $index))->where('is_active', 1)->exists();
            if (!$syntheticProfile) {
                throw new RuntimeException('Refusing to reset a non-demo staff profile');
            }
            if (!Hash::check($password, $account->password_hash)) {
                // Only migrate the original demo password. Preserve subsequent user changes.
                if (!Hash::check((string) getenv('HMS_DEMO_PASSWORD'), $account->password_hash)) {
                    $results[] = "$email $roleName BLOCKED (custom password preserved)";
                    continue;
                }
                $changed = DB::table('account')->where('account_id', $account->account_id)
                    ->where('password_hash', $account->password_hash)
                    ->update(['password_hash' => Hash::make($password)]);
                if ($changed !== 1) throw new RuntimeException('Concurrent staff password change');
                $rotated = true;
            }
        }
        try {
            $response = $auth->login(['email' => $email, 'password' => $password]);
        } catch (\App\Shared\Exceptions\BusinessException $e) {
            if ($created || $rotate) throw new RuntimeException('Demo staff authentication failed', 0, $e);
            $results[] = "$email $roleName BLOCKED (existing credentials differ)";
            continue;
        }
        if (($response['role'] ?? null) !== $roleName || empty($response['accessToken'])) {
            throw new RuntimeException('Unexpected demo staff authentication response');
        }
        // Only log role/account outcome, never password, token, or hash.
        $results[] = "$email $roleName PASS (".($rotated ? 'rotated' : ($created ? 'created' : 'existing')).')';
        unset($response);
    }
    return $results;
});
foreach ($staffResults as $result) echo "Render staff login: $result".PHP_EOL;
