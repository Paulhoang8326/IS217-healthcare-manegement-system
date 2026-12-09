<?php

namespace App\Modules\LabTestRequest\Resources;

use App\Models\LabTestRequestItem;

final class LabTestRequestItemResponse
{
    public static function toResponse(LabTestRequestItem $item): array
    {
        $price = $item->getAttribute('snapshot_price');

        return [
            'labTestId' => $item->labTest?->lab_test_id,
            'labTestName' => $item->labTest?->lab_test_name,
            'snapshotPrice' => $price === null ? null : (float) $price,
        ];
    }
}
