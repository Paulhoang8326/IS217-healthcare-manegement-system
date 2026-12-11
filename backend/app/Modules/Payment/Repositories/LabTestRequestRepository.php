<?php

namespace App\Modules\Payment\Repositories;

use App\Models\LabTestRequest;
use Illuminate\Database\Eloquent\Collection;

class LabTestRequestRepository
{
    /** @return Collection<int, LabTestRequest> */
    public function findByMedRecord_MedicalRecordId(int $medicalRecordId): Collection
    {
        return LabTestRequest::where('med_record_id', $medicalRecordId)->get()
            ->each(fn (LabTestRequest $request) => $request->setDateFormat('Y-m-d H:i:s.u'));
    }

    public function save(LabTestRequest $request): LabTestRequest
    {
        if (! $request->exists || $request->isDirty()) {
            $request->save();
        }

        return $request;
    }
}
