<?php

namespace App\Modules\MedicalRecord\Repositories\Workflow;

use App\Enums\MedicalServiceRequestStatus;
use App\Models\MedicalServiceRequest;

class MedicalServiceRequestRepository
{
    public function countByMedRecord_MedicalRecordIdAndStatusNot(?int $medRecordId, MedicalServiceRequestStatus $status): int
    {
        return MedicalServiceRequest::query()
            ->where('med_record_id', $medRecordId)
            ->where('status', '<>', $status->value)
            ->count();
    }
}
