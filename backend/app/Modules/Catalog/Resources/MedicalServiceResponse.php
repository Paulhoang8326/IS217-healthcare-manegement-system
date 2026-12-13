<?php

namespace App\Modules\Catalog\Resources;

use App\Models\MedicalService;

final class MedicalServiceResponse
{
    public static function toEntity(array $request): MedicalService
    {
        $medicalService = new MedicalService;
        $medicalService->medical_service_name = self::normalize($request['medicalServiceName']);
        $medicalService->price = $request['price'];
        $medicalService->is_active = 1;

        return $medicalService;
    }

    public static function updateEntityFromRequest(array $request, MedicalService $medicalService): void
    {
        $medicalService->medical_service_name = self::normalize($request['medicalServiceName']);
        $medicalService->price = $request['price'];
    }

    public static function toResponse(MedicalService $medicalService): array
    {
        $price = $medicalService->getAttributes()['price'] ?? null;

        return [
            'medServiceId' => $medicalService->med_service_id,
            'medicalServiceName' => $medicalService->medical_service_name,
            'price' => $price === null ? null : (float) $price,
            'active' => $medicalService->is_active === 1,
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
