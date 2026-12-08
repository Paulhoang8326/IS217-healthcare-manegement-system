<?php

namespace App\Modules\MedicalServiceRequest\Resources;

use App\Models\MedicalServiceResult;
use App\Shared\Support\JavaDate;

final class MedicalServiceResultResponse
{
    public static function toResponse(MedicalServiceResult $result): array
    {
        return [
            'medServiceResultId' => $result->med_service_result_id,
            'medServiceRequestId' => $result->med_ser_req_id,
            'resultData' => $result->result_data,
            'createdAt' => JavaDate::localDateTime($result->getAttribute('created_at')),
        ];
    }
}
