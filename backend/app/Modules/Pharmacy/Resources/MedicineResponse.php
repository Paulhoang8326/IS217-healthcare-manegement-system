<?php

namespace App\Modules\Pharmacy\Resources;

use App\Models\Medicine;

final class MedicineResponse
{
    public static function toEntity(array $request): Medicine
    {
        $medicine = new Medicine;
        $medicine->medicine_name = self::normalize($request['medicineName']);
        $medicine->active_ingredient = self::normalize($request['activeIngredient']);
        $medicine->unit = self::normalize($request['unit']);
        $medicine->description = self::normalize($request['description']);
        $medicine->is_active = 1;
        $medicine->selling_price = $request['sellingPrice'] ?? '0';

        return $medicine;
    }

    public static function updateEntityFromRequest(array $request, Medicine $medicine): void
    {
        $medicine->medicine_name = self::normalize($request['medicineName']);
        $medicine->active_ingredient = self::normalize($request['activeIngredient']);
        $medicine->unit = self::normalize($request['unit']);
        $medicine->description = self::normalize($request['description']);
        if ($request['sellingPrice'] !== null) {
            $medicine->selling_price = $request['sellingPrice'];
        }
    }

    public static function toResponse(Medicine $medicine): array
    {
        $sellingPrice = $medicine->getAttributes()['selling_price'] ?? null;

        return [
            'medicineId' => $medicine->medicine_id,
            'medicineName' => $medicine->medicine_name,
            'activeIngredient' => $medicine->active_ingredient,
            'unit' => $medicine->unit,
            'description' => $medicine->description,
            'active' => $medicine->is_active === 1,
            'sellingPrice' => $sellingPrice === null ? null : (float) $sellingPrice,
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
