<?php

namespace App\Modules\Catalog\Resources;

use App\Models\Specialty;
use App\Shared\Support\JavaDate;

final class SpecialtyResponse
{
    public static function toEntity(array $request): Specialty
    {
        $specialty = new Specialty;
        $specialty->specialty_code = self::normalize($request['specialtyCode']);
        $specialty->specialty_name = self::normalize($request['specialtyName']);
        $specialty->is_active = 1;

        return $specialty;
    }

    public static function updateEntityFromRequest(array $request, Specialty $specialty): void
    {
        $specialty->specialty_code = self::normalize($request['specialtyCode']);
        $specialty->specialty_name = self::normalize($request['specialtyName']);
    }

    public static function toResponse(Specialty $specialty): array
    {
        return [
            'specialtyId' => $specialty->specialty_id,
            'specialtyCode' => $specialty->specialty_code,
            'specialtyName' => $specialty->specialty_name,
            'active' => $specialty->isActive(),
            'createdAt' => JavaDate::localDateTime($specialty->getAttribute('created_at')),
            'updatedAt' => JavaDate::localDateTime($specialty->getAttribute('updated_at')),
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
