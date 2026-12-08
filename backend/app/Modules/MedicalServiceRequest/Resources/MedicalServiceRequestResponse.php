<?php

namespace App\Modules\MedicalServiceRequest\Resources;

use App\Models\MedicalServiceRequest;
use App\Shared\Support\JavaDate;

final class MedicalServiceRequestResponse
{
    public static function toResponse(MedicalServiceRequest $request): array
    {
        return [
            'medServiceRequestId' => $request->med_ser_req_id,
            'medRecordId' => $request->med_record_id,
            'requestCode' => $request->request_code,
            'status' => $request->getAttribute('status')->value,
            'paymentStatus' => $request->getAttribute('payment_status')->value,
            'totalPrice' => $request->total_price === null ? null : (float) $request->total_price,
            'currency' => $request->currency,
            'note' => $request->note,
            'createdAt' => JavaDate::localDateTime($request->getAttribute('created_at')),
            'updatedAt' => JavaDate::localDateTime($request->getAttribute('updated_at')),
            'confirmedAt' => JavaDate::localDateTime($request->getAttribute('confirmed_at')),
            'cancelledAt' => JavaDate::localDateTime($request->getAttribute('cancelled_at')),
            'paidAt' => JavaDate::localDateTime($request->getAttribute('paid_at')),
            'patientName' => $request->medRecord?->patient?->full_name,
            'items' => $request->items->map(MedicalServiceRequestItemResponse::toResponse(...))->all(),
        ];
    }
}
