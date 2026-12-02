<?php

use App\Enums\LabTestRequestStatus;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Modules\MedicalRecord\Services\MedicalRecordWorkflowService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

try {
    $root = dirname(__DIR__, 4);
    require $root.'/vendor/autoload.php';
    $app = require $root.'/bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();
    Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00'));

    if (DB::connection()->getDriverName() !== 'mysql' || DB::connection()->getDatabaseName() !== 'healthcare_test') {
        throw new RuntimeException('Workflow worker requires the dedicated healthcare_test MySQL database');
    }

    /** @var array{mode: string, medicalRecordId: int, labTestRequestId?: int} $payload */
    $payload = json_decode(base64_decode($argv[1] ?? '', true) ?: '', true, 512, JSON_THROW_ON_ERROR);
    $mode = $payload['mode'];
    $medicalRecordId = $payload['medicalRecordId'];
    $connectionId = (int) DB::selectOne('SELECT CONNECTION_ID() AS id')->id;

    fwrite(STDOUT, 'START '.$connectionId."\n");
    fflush(STDOUT);

    $result = DB::transaction(function () use ($app, $mode, $medicalRecordId, $payload, $connectionId): array {
        $service = $app->make(MedicalRecordWorkflowService::class);
        $record = MedicalRecord::findOrFail($medicalRecordId);

        if ($mode === 'hold_validate_create') {
            $service->validateCanCreateRequest($record);
            fwrite(STDOUT, 'READY '.$connectionId."\n");
            fflush(STDOUT);
            stream_set_timeout(STDIN, 20);
            if (trim((string) fgets(STDIN)) !== 'commit') {
                throw new RuntimeException('Workflow holder was not released');
            }

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        if ($mode === 'run_validate_create') {
            $service->validateCanCreateRequest($record);

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        if ($mode === 'hold_validate_update') {
            $service->validateCanUpdateRequest($record);
            fwrite(STDOUT, 'READY '.$connectionId."\n");
            fflush(STDOUT);
            stream_set_timeout(STDIN, 20);
            if (trim((string) fgets(STDIN)) !== 'commit') {
                throw new RuntimeException('Workflow holder was not released');
            }

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        if ($mode === 'run_validate_update') {
            $service->validateCanUpdateRequest($record);

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        if ($mode === 'hold_complete_if_ready') {
            $labId = $payload['labTestRequestId'] ?? null;
            if ($labId !== null) {
                $lab = LabTestRequest::findOrFail($labId);
                $lab->setAttribute('status', LabTestRequestStatus::RESULT_AVAILABLE);
                $lab->save();
            }
            $service->completeIfReady($medicalRecordId);
            fwrite(STDOUT, 'READY '.$connectionId."\n");
            fflush(STDOUT);
            stream_set_timeout(STDIN, 20);
            if (trim((string) fgets(STDIN)) !== 'commit') {
                throw new RuntimeException('Workflow holder was not released');
            }

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        if ($mode === 'run_complete_if_ready') {
            $service->completeIfReady($medicalRecordId);

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        throw new RuntimeException('Unknown workflow worker mode: '.$mode);
    });

    fwrite(STDOUT, 'RESULT '.json_encode(['success' => true] + $result, JSON_THROW_ON_ERROR)."\n");
    exit(0);
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage()."\n");
    fwrite(STDOUT, 'RESULT '.json_encode(['success' => false, 'message' => $e->getMessage()], JSON_THROW_ON_ERROR)."\n");
    exit(1);
}
