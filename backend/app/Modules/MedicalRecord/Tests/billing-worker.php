<?php

use App\Enums\LabTestRequestStatus;
use App\Enums\MedicalServiceRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Models\MedicalServiceRequest;
use App\Models\PaymentRecord;
use App\Modules\MedicalRecord\Services\MedicalRecordBillingService;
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
        throw new RuntimeException('Billing worker requires the dedicated healthcare_test MySQL database');
    }

    /** @var array{mode: string, medicalRecordId: int, amount: string, requestCode: string} $payload */
    $payload = json_decode(base64_decode($argv[1] ?? '', true) ?: '', true, 512, JSON_THROW_ON_ERROR);
    $mode = $payload['mode'];
    $medicalRecordId = $payload['medicalRecordId'];
    $connectionId = (int) DB::selectOne('SELECT CONNECTION_ID() AS id')->id;

    fwrite(STDOUT, 'START '.$connectionId."\n");
    fflush(STDOUT);

    $result = DB::transaction(function () use ($app, $mode, $medicalRecordId, $payload, $connectionId): array {
        $service = $app->make(MedicalRecordBillingService::class);

        if ($mode === 'hold_lab_and_sync') {
            LabTestRequest::create([
                'med_record_id' => $medicalRecordId,
                'request_code' => $payload['requestCode'],
                'status' => LabTestRequestStatus::NOT_COLLECTED,
                'payment_status' => PaymentStatus::UNPAID,
                'total_price' => $payload['amount'],
            ]);
            $service->syncBilling($medicalRecordId);
            fwrite(STDOUT, 'READY '.$connectionId."\n");
            fflush(STDOUT);
            stream_set_timeout(STDIN, 20);
            if (trim((string) fgets(STDIN)) !== 'commit') {
                throw new RuntimeException('Billing worker was not released');
            }

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        // Simulates PaymentRecordServiceImpl#recordMedicalRecordCashPayment holding row locks through syncBilling and settlement before commit.
        if ($mode === 'hold_payment_after_sync') {
            MedicalRecord::whereKey($medicalRecordId)->lockForUpdate()->firstOrFail();
            $service->syncBilling($medicalRecordId);
            $payment = PaymentRecord::where('med_record_id', $medicalRecordId)->lockForUpdate()->firstOrFail();
            $totalPrice = $payment->getAttribute('total_price');
            $payment->setAttribute('received_amount', $totalPrice);
            $payment->setAttribute('payment_status', PaymentStatus::PAID);
            $payment->setAttribute('paid_at', now());
            $payment->save();

            fwrite(STDOUT, 'READY '.$connectionId."\n");
            fflush(STDOUT);
            stream_set_timeout(STDIN, 20);
            if (trim((string) fgets(STDIN)) !== 'commit') {
                throw new RuntimeException('Payment holder worker was not released');
            }

            return ['mode' => $mode, 'connectionId' => $connectionId, 'paidAmount' => (string) $totalPrice];
        }

        if ($mode === 'add_service_and_sync') {
            MedicalServiceRequest::create([
                'med_record_id' => $medicalRecordId,
                'request_code' => $payload['requestCode'],
                'status' => MedicalServiceRequestStatus::NOT_COLLECTED,
                'payment_status' => PaymentStatus::UNPAID,
                'total_price' => $payload['amount'],
            ]);
            $service->syncBilling($medicalRecordId);

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        if ($mode === 'sync_only') {
            $service->syncBilling($medicalRecordId);

            return ['mode' => $mode, 'connectionId' => $connectionId];
        }

        // Simulates PaymentRecordServiceImpl#recordMedicalRecordCashPayment calling syncBilling before locking and paying PaymentRecord.
        if ($mode === 'sync_and_pay_full') {
            $service->syncBilling($medicalRecordId);
            $payment = PaymentRecord::where('med_record_id', $medicalRecordId)->lockForUpdate()->firstOrFail();
            $totalPrice = $payment->getAttribute('total_price');
            $payment->setAttribute('received_amount', $totalPrice);
            $payment->setAttribute('payment_status', PaymentStatus::PAID);
            $payment->setAttribute('paid_at', now());
            $payment->save();

            return ['mode' => $mode, 'connectionId' => $connectionId, 'paidAmount' => (string) $totalPrice];
        }

        throw new RuntimeException('Unknown billing worker mode: '.$mode);
    });

    fwrite(STDOUT, 'RESULT '.json_encode(['success' => true] + $result, JSON_THROW_ON_ERROR)."\n");
    exit(0);
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage()."\n");
    fwrite(STDOUT, 'RESULT '.json_encode(['success' => false, 'message' => $e->getMessage()], JSON_THROW_ON_ERROR)."\n");
    exit(1);
}
