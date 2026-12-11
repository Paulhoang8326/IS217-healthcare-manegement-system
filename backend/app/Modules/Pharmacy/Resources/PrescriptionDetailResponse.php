<?php

namespace App\Modules\Pharmacy\Resources;

use App\Models\Medicine;
use App\Models\Prescription;
use App\Models\PrescriptionDetail;

final class PrescriptionDetailResponse
{
    public static function toEntity(array $request, Prescription $prescription, Medicine $medicine): PrescriptionDetail
    {
        $detail = new PrescriptionDetail;
        $detail->prescription()->associate($prescription);
        $detail->medicine()->associate($medicine);
        $detail->dosage = self::normalize($request['dosage']);
        $detail->frequency = self::normalize($request['frequency']);
        $detail->duration = self::normalize($request['duration']);
        $detail->quantity = $request['quantity'];
        $detail->instruction = self::normalize($request['instruction']);

        return $detail;
    }

    /**
     * @return array<string, mixed>
     */
    public static function toResponse(PrescriptionDetail $detail): array
    {
        $medicine = $detail->medicine;

        return [
            'prescriptionDetailId' => $detail->prescription_detail_id,
            'medicineId' => $medicine?->medicine_id,
            'medicineName' => $medicine?->medicine_name,
            'dosage' => $detail->dosage,
            'frequency' => $detail->frequency,
            'duration' => $detail->duration,
            'quantity' => $detail->quantity,
            'instruction' => $detail->instruction,
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
