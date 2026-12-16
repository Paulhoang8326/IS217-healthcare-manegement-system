<?php

namespace App\Modules\Admission\Resources;

use App\Models\AdmissionRequest;
use App\Shared\Support\JavaDate;

final class AdmissionRequestResponse
{
    public static function toResponse(AdmissionRequest $admission): array
    {
        $patient = $admission->patient;
        $bed = $admission->bed;
        $room = $bed?->room;

        return [
            'admissionId' => $admission->admission_id,
            'patientId' => $patient?->patient_id,
            'patientFullName' => $patient?->full_name,
            'medRecordId' => $admission->medicalRecord?->med_record_id,
            'bedId' => $bed?->bed_id,
            'bedRoomCode' => $room?->room_code,
            'bedRoomPosition' => $room?->position,
            'admissionDate' => JavaDate::localDate($admission->getAttribute('admission_date')),
            'dischargeDate' => JavaDate::localDate($admission->getAttribute('discharge_date')),
            'status' => $admission->getAttribute('status')->value,
            'totalPrice' => $admission->total_price === null ? null : (float) $admission->total_price,
        ];
    }
}
