<?php

namespace App\Modules\Catalog\Resources;

use App\Models\ConsultationFee;
use App\Shared\Support\JavaDate;

final class ConsultationFeeResponse
{
    public static function toEntity(array $request): ConsultationFee
    {
        $consultationFee = new ConsultationFee;
        $consultationFee->fee_code = self::normalize($request['feeCode']);
        $consultationFee->fee_name = self::normalize($request['feeName']);
        $consultationFee->price = $request['price'];
        $consultationFee->is_active = 1;

        return $consultationFee;
    }

    public static function updateEntityFromRequest(array $request, ConsultationFee $consultationFee): void
    {
        $consultationFee->fee_code = self::normalize($request['feeCode']);
        $consultationFee->fee_name = self::normalize($request['feeName']);
        $consultationFee->price = $request['price'];
    }

    public static function toResponse(ConsultationFee $consultationFee): array
    {
        $specialtyRef = $consultationFee->specialtyRef;
        $price = $consultationFee->getAttributes()['price'] ?? null;

        return [
            'feeId' => $consultationFee->fee_id,
            'feeCode' => $consultationFee->fee_code,
            'feeName' => $consultationFee->fee_name,
            'specialty' => $specialtyRef !== null ? $specialtyRef->specialty_name : $consultationFee->specialty,
            'specialtyId' => $specialtyRef?->specialty_id,
            'specialtyCode' => $specialtyRef?->specialty_code,
            'specialtyName' => $specialtyRef?->specialty_name,
            'price' => $price === null ? null : (float) $price,
            'active' => $consultationFee->isActive(),
            'createdAt' => JavaDate::localDateTime($consultationFee->getAttribute('created_at')),
            'updatedAt' => JavaDate::localDateTime($consultationFee->getAttribute('updated_at')),
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
