<?php

use Illuminate\Contracts\Console\Kernel as ConsoleKernel;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

$root = dirname(__DIR__, 2).'/backend';
require $root.'/vendor/autoload.php';
$app = require $root.'/bootstrap/app.php';
$app->make(ConsoleKernel::class)->bootstrap();
if (DB::connection()->getDriverName() !== 'mysql' || DB::connection()->getDatabaseName() !== 'healthcare_test') {
    throw new RuntimeException('Issue14 worker requires the dedicated healthcare_test MySQL database');
}
$job = json_decode(base64_decode($argv[1]), true, 512, JSON_THROW_ON_ERROR);
Carbon::setTestNow(Carbon::parse($job['now'] ?? '2026-11-17 09:09:59'));
config(['jwt.secret' => 'person-one-test-secret', 'sepay.webhook-secret' => 'webhook-test-secret', 'sepay.account-number' => '123456']);
DB::statement('SET SESSION innodb_lock_wait_timeout = 15');
$connectionId = (int) DB::selectOne('SELECT CONNECTION_ID() AS id')->id;
fwrite(STDOUT, 'CONNECTION '.$connectionId."\n");
fflush(STDOUT);
// Hold the real UPDATE only after the service has loaded version 0. The first
// booking commits version 1 while this request waits; its actual PUT must be 409.
if ($job['operation'] === 'update-stale') {
    DB::connection()->beforeExecuting(static function (string $sql): void {
        if (str_starts_with(strtolower($sql), 'update `doctor_schedule`')) {
            fwrite(STDOUT, "LOADED\n");
            fflush(STDOUT);
        }
    });
}
DB::listen(static function (QueryExecuted $event) use ($job): void {
    if (($job['pauseAfterLock'] ?? false) && str_contains(strtolower($event->sql), 'for update')
        && str_contains($event->sql, '`'.($job['lockTable'] ?? 'doctor_schedule').'`')) {
        fwrite(STDOUT, "READY\n");
        fflush(STDOUT);
        if (trim((string) fgets(STDIN)) !== 'commit') {
            throw new RuntimeException('Lock holder not released');
        }
    }
});
try {
    $result = DB::transaction(function () use ($app, $job): array {
        $operation = $job['operation'];
        if ($operation === 'expire') {
            $result = ['status' => 200, 'exitCode' => $app->make(ConsoleKernel::class)->call('appointments:expire-payment-reservations')];
        } else {
            $request = Request::create($job['path'], $job['method'], server: [
                'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
                'HTTP_X_SECRET_KEY' => 'webhook-test-secret', 'HTTP_AUTHORIZATION' => $job['authorization'] ?? '',
            ], content: json_encode($job['payload'] ?? new stdClass, JSON_THROW_ON_ERROR));
            $kernel = $app->make(HttpKernel::class);
            $response = $kernel->handle($request);
            $result = ['status' => $response->getStatusCode(), 'body' => $response->getContent()];
            $kernel->terminate($request, $response);
        }
        if ($job['hold'] ?? false) {
            fwrite(STDOUT, "READY\n");
            fflush(STDOUT);
            if (trim((string) fgets(STDIN)) !== 'commit') {
                throw new RuntimeException('Transaction holder not released');
            }
        }
        if ($job['rollback'] ?? false) {
            throw new RuntimeException('ISSUE14_FORCED_ROLLBACK');
        }

        return $result;
    });
    fwrite(STDOUT, 'RESULT '.json_encode($result, JSON_THROW_ON_ERROR)."\n");
} catch (Throwable $e) {
    if ($e->getMessage() === 'ISSUE14_FORCED_ROLLBACK') {
        fwrite(STDOUT, 'RESULT '.json_encode(['status' => 200, 'rolledBack' => true], JSON_THROW_ON_ERROR)."\n");
    } else {
        fwrite(STDOUT, 'RESULT '.json_encode(['exception' => $e::class, 'message' => $e->getMessage()], JSON_THROW_ON_ERROR)."\n");
        exit(1);
    }
}
