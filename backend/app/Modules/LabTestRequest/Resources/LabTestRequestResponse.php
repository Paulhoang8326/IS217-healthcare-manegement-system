<?php

namespace App\Modules\LabTestRequest\Resources;

use App\Models\LabTestRequest;
use App\Shared\Support\JavaDate;

final class LabTestRequestResponse
{
    public static function toResponse(LabTestRequest $request): array
    {
        return [
            'labTestRequestId' => $request->lab_test_request_id,
            'medRecordId' => $request->medRecord?->med_record_id,
            'requestCode' => $request->request_code,
            'status' => $request->getAttribute('status')?->value,
            'paymentStatus' => $request->getAttribute('payment_status')?->value,
            'totalPrice' => $request->total_price === null ? null : (float) $request->total_price,
            'note' => $request->note,
            'createdAt' => JavaDate::localDateTime($request->getAttribute('created_at')),
            'updatedAt' => JavaDate::localDateTime($request->getAttribute('updated_at')),
            'paidAt' => JavaDate::localDateTime($request->getAttribute('paid_at')),
            'patientName' => $request->medRecord?->patient?->full_name,
            'items' => $request->items->map(LabTestRequestItemResponse::toResponse(...))->all(),
        ];
    }
}
