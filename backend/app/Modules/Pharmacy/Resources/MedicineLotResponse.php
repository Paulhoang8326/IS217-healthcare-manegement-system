<?php

namespace App\Modules\Pharmacy\Resources;

use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Shared\Support\JavaDate;

final class MedicineLotResponse
{
    public static function toEntity(array $request, Medicine $medicine): MedicineLot
    {
        $medicineLot = new MedicineLot;
        $medicineLot->medicine()->associate($medicine);
        $medicineLot->lot_number = self::normalize($request['lotNumber']);
        $medicineLot->manufacturing_date = $request['manufacturingDate'];
        $medicineLot->expiry_date = $request['expiryDate'];
        $medicineLot->quantity = $request['quantity'];
        $medicineLot->import_price = $request['importPrice'];
        $medicineLot->is_active = 1;
        if ($request['importDate'] !== null) {
            $medicineLot->import_date = $request['importDate'];
        }

        return $medicineLot;
    }

    public static function updateEntityFromRequest(array $request, MedicineLot $medicineLot, Medicine $medicine): void
    {
        $medicineLot->medicine()->associate($medicine);
        $medicineLot->lot_number = self::normalize($request['lotNumber']);
        $medicineLot->manufacturing_date = $request['manufacturingDate'];
        $medicineLot->expiry_date = $request['expiryDate'];
        $medicineLot->quantity = $request['quantity'];
        $medicineLot->import_price = $request['importPrice'];
        if ($request['importDate'] !== null) {
            $medicineLot->import_date = $request['importDate'];
        }
    }

    public static function toResponse(MedicineLot $medicineLot): array
    {
        $medicine = $medicineLot->medicine;
        $importPrice = $medicineLot->getAttributes()['import_price'] ?? null;

        return [
            'medicineLotId' => $medicineLot->medicine_lot_id,
            'medicineId' => $medicine?->medicine_id,
            'medicineName' => $medicine?->medicine_name,
            'lotNumber' => $medicineLot->lot_number,
            'manufacturingDate' => JavaDate::localDate($medicineLot->getAttribute('manufacturing_date')),
            'expiryDate' => JavaDate::localDate($medicineLot->getAttribute('expiry_date')),
            'quantity' => $medicineLot->quantity,
            'importPrice' => $importPrice === null ? null : (float) $importPrice,
            'active' => $medicineLot->is_active === 1,
            'importDate' => JavaDate::localDate($medicineLot->getAttribute('import_date')),
        ];
    }

    private static function normalize(?string $value): ?string
    {
        return $value === null ? null : trim($value, "\x00..\x20");
    }
}
