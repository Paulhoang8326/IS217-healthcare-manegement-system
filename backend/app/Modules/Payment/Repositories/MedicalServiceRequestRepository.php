<?php

namespace App\Modules\Payment\Repositories;

use App\Models\MedicalServiceRequest;
use Illuminate\Database\Eloquent\Collection;

class MedicalServiceRequestRepository
{
    /** @return Collection<int, MedicalServiceRequest> */
    public function findByMedRecord_MedicalRecordId(int $medicalRecordId): Collection
    {
        return MedicalServiceRequest::where('med_record_id', $medicalRecordId)->get()
            ->each(fn (MedicalServiceRequest $request) => $request->setDateFormat('Y-m-d H:i:s.u'));
    }

    public function save(MedicalServiceRequest $request): MedicalServiceRequest
    {
        if (! $request->exists || $request->isDirty()) {
            $request->save();
        }

        return $request;
    }
}
