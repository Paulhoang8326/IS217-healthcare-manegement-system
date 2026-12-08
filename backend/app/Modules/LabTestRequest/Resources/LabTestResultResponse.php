<?php

namespace App\Modules\LabTestRequest\Resources;

use App\Models\LabTestResult;
use App\Shared\Support\JavaDate;

final class LabTestResultResponse
{
    public static function toResponse(LabTestResult $result): array
    {
        return [
            'labTestResultId' => $result->lab_test_result_id,
            'labTestRequestId' => $result->labTestRequest?->lab_test_request_id,
            'resultData' => $result->result_data,
            'resultDate' => JavaDate::localDateTime($result->getAttribute('result_date')),
        ];
    }
}
