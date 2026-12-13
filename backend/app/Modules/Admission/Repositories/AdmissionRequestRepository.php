<?php

namespace App\Modules\Admission\Repositories;

use App\Models\AdmissionRequest;
use Illuminate\Database\Eloquent\Collection;

class AdmissionRequestRepository
{
    /** @return Collection<int, AdmissionRequest> */
    public function findAll(): Collection
    {
        return AdmissionRequest::with(['patient', 'medicalRecord', 'bed.room'])->get();
    }

    /** @return Collection<int, AdmissionRequest> */
    public function findAllByPatient_PatientId(int $patientId): Collection
    {
        return AdmissionRequest::with(['patient', 'medicalRecord', 'bed.room'])->where('patient_id', $patientId)->get();
    }

    public function existsByMedicalRecord_MedicalRecordId(int $medicalRecordId): bool
    {
        return AdmissionRequest::where('med_record_id', $medicalRecordId)->exists();
    }

    public function findById(int $id): ?AdmissionRequest
    {
        return AdmissionRequest::find($id);
    }

    public function save(AdmissionRequest $admission): AdmissionRequest
    {
        $admission->save();

        return $admission;
    }
}
