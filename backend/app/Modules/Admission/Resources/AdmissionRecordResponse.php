<?php

namespace App\Modules\Admission\Resources;

use App\Models\AdmissionRecord;
use App\Shared\Support\JavaDate;

final class AdmissionRecordResponse
{
    public static function toResponse(AdmissionRecord $record): array
    {
        return [
            'admissionRecordId' => $record->admission_record_id,
            'admissionId' => $record->admissionRequest?->admission_id,
            'bloodPressure' => $record->blood_pressure,
            'heartRate' => $record->heart_rate,
            'temperature' => $record->temperature,
            'recordDate' => JavaDate::localDateTime($record->getAttribute('record_date')),
        ];
    }
}
