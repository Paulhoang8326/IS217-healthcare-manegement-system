<?php

namespace App\Modules\MedicalRecord\Repositories\Workflow;

use App\Enums\LabTestRequestStatus;
use App\Models\LabTestRequest;

class LabTestRequestRepository
{
    public function countByMedRecord_MedicalRecordIdAndStatusNot(?int $medRecordId, LabTestRequestStatus $status): int
    {
        return LabTestRequest::query()
            ->where('med_record_id', $medRecordId)
            ->where('status', '<>', $status->value)
            ->count();
    }
}
