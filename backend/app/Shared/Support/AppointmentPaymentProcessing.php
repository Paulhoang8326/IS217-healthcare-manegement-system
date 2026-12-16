<?php

namespace App\Shared\Support;

use App\Enums\AppointmentPaymentProcessingStatus;
use App\Models\PaymentTransaction;

final class AppointmentPaymentProcessing
{
    public static function received(array $payload): string
    {
        return json_encode(['payload' => $payload, 'processing' => [
            'type' => 'APPOINTMENT_SEPAY', 'status' => AppointmentPaymentProcessingStatus::RECEIVED->value,
            'receivedAt' => now()->toIso8601String(), 'processedAt' => null, 'reason' => null,
        ]], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }

    public static function read(PaymentTransaction $transaction): ?array
    {
        $data = json_decode($transaction->raw_data ?? '', true);

        return is_array($data) && is_array($data['payload'] ?? null)
            && ($data['processing']['type'] ?? null) === 'APPOINTMENT_SEPAY' ? $data : null;
    }

    public static function finish(PaymentTransaction $transaction, AppointmentPaymentProcessingStatus $status, ?string $reason = null): void
    {
        $data = self::read($transaction) ?? throw new \LogicException('Missing appointment payment metadata');
        $data['processing']['status'] = $status->value;
        $data['processing']['reason'] = $reason;
        $data['processing']['processedAt'] = now()->toIso8601String();
        $transaction->raw_data = json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }
}
