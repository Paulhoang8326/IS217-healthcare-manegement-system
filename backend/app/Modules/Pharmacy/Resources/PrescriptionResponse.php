<?php

namespace App\Modules\Pharmacy\Resources;

use App\Enums\PaymentStatus;
use App\Models\MedicalRecord;
use App\Models\Prescription;
use App\Models\PrescriptionDetail;
use App\Shared\Support\JavaDate;

final class PrescriptionResponse
{
    public static function toEntity(array $request, MedicalRecord $medicalRecord): Prescription
    {
        $prescription = new Prescription;
        $prescription->medicalRecord()->associate($medicalRecord);
        $prescription->note = self::normalize($request['note']);
        $prescription->is_active = 1;

        return $prescription;
    }

    public static function updateEntityFromRequest(array $request, Prescription $prescription): void
    {
        $prescription->note = self::normalize($request['note']);
    }

    /**
     * @return array<string, mixed>
     */
    public static function toResponse(Prescription $prescription): array
    {
        $medicalRecord = $prescription->medicalRecord;
        $paymentRecord = $prescription->paymentRecord;
        $paymentStatus = $paymentRecord?->getAttribute('payment_status');
        $totalPrice = $paymentRecord?->getAttributes()['total_price'] ?? null;

        return [
            'prescriptionId' => $prescription->prescription_id,
            'medicalRecordId' => $medicalRecord?->med_record_id,
            'note' => $prescription->note,
            'active' => $prescription->is_active === 1,
            'createdAt' => JavaDate::localDateTime($prescription->getAttribute('created_at')),
            'updatedAt' => JavaDate::localDateTime($prescription->getAttribute('updated_at')),
            'details' => $prescription->prescriptionDetails
                ->map(fn (PrescriptionDetail $detail): array => PrescriptionDetailResponse::toResponse($detail))
                ->values()
                ->all(),
            'paymentStatus' => $paymentStatus instanceof PaymentStatus ? $paymentStatus->value : null,
            'totalPrice' => $totalPrice === null ? null : (float) $totalPrice,
        ];
    }

    public static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
