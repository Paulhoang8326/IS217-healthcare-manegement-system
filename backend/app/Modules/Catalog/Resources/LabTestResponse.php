<?php

namespace App\Modules\Catalog\Resources;

use App\Models\LabTest;

final class LabTestResponse
{
    public static function toEntity(array $request): LabTest
    {
        $labTest = new LabTest;
        $labTest->lab_test_name = self::normalize($request['labTestName']);
        $labTest->price = $request['price'];
        $labTest->is_active = 1;

        return $labTest;
    }

    public static function updateEntityFromRequest(array $request, LabTest $labTest): void
    {
        $labTest->lab_test_name = self::normalize($request['labTestName']);
        $labTest->price = $request['price'];
    }

    public static function toResponse(LabTest $labTest): array
    {
        $price = $labTest->getAttributes()['price'] ?? null;

        return [
            'labTestId' => $labTest->lab_test_id,
            'labTestName' => $labTest->lab_test_name,
            'price' => $price === null ? null : (float) $price,
            'active' => $labTest->is_active === 1,
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
