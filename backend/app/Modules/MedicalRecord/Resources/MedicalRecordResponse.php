<?php

namespace App\Modules\MedicalRecord\Resources;

use App\Models\MedicalRecord;
use App\Shared\Support\JavaDate;

final class MedicalRecordResponse
{
    public static function toResponse(MedicalRecord $record): array
    {
        $schedule = $record->appointment?->doctorSchedule;

        return [
            'medicalRecordId' => $record->med_record_id,
            'appointmentId' => $record->appointment?->appointment_id,
            'patientId' => $record->patient?->patient_id,
            'patientName' => $record->patient?->full_name,
            'doctorId' => $record->doctor?->doctor_id,
            'doctorName' => $record->doctor?->full_name,
            'specialtyName' => $record->doctor?->specialty?->specialty_name,
            'doctorScheduleId' => $schedule?->doctor_schedule_id,
            'appointmentDate' => JavaDate::localDate($schedule?->getAttribute('schedule_date')),
            'initialDiagnosis' => $record->initial_diagnosis,
            'clinicalConclusion' => $record->clinical_conclusion,
            'conclusionType' => $record->getAttribute('conclusion_type')?->value,
            'clinicalNotes' => $record->clinical_notes,
            'treatmentPlan' => $record->treatment_plan,
            'status' => $record->getAttribute('status')?->value,
            'totalPrice' => $record->total_price === null ? null : (float) $record->total_price,
            'createdAt' => JavaDate::localDateTime($record->getAttribute('created_at')),
            'updatedAt' => JavaDate::localDateTime($record->getAttribute('updated_at')),
            'completedAt' => JavaDate::localDateTime($record->getAttribute('completed_at')),
            'lockedAt' => JavaDate::localDateTime($record->getAttribute('locked_at')),
            'version' => $record->version_number,
        ];
    }
}
