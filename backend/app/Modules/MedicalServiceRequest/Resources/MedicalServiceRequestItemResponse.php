<?php

namespace App\Modules\MedicalServiceRequest\Resources;

use App\Models\MedicalServiceRequestItem;

final class MedicalServiceRequestItemResponse
{
    public static function toResponse(MedicalServiceRequestItem $item): array
    {
        $price = $item->getAttribute('snapshot_price');

        return [
            'medServiceId' => $item->med_service_id,
            'medicalServiceName' => $item->medicalService->medical_service_name,
            'snapshotPrice' => $price === null ? null : (float) $price,
        ];
    }
}
