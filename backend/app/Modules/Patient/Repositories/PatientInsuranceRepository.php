<?php

namespace App\Modules\Patient\Repositories;

use App\Models\PatientInsurance;
use App\Modules\Patient\Services\PatientInsuranceWriteFailure;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;

class PatientInsuranceRepository
{
    public function findById(int $id): ?PatientInsurance
    {
        return PatientInsurance::find($id);
    }

    public function deleteById(int $id): void
    {
        $this->findById($id)?->delete();
    }

    public function existsByInsuranceNumAndPatientInsuranceIdNot(string $insuranceNum, int $patientInsuranceId): bool
    {
        return PatientInsurance::query()
            ->where('insurance_num', $insuranceNum)
            ->where('patient_insurance_id', '<>', $patientInsuranceId)
            ->exists();
    }

    public function existsByInsuranceNum(string $insuranceNum): bool
    {
        return PatientInsurance::query()->where('insurance_num', $insuranceNum)->exists();
    }

    public function existsByPatient_PatientIdAndStatus(int $patientId, string $status): bool
    {
        return PatientInsurance::query()
            ->where('patient_id', $patientId)
            ->where('status', $status)
            ->exists();
    }

    public function save(PatientInsurance $insurance): PatientInsurance
    {
        $creating = ! $insurance->exists;
        PatientInsuranceWriteFailure::checkColumnWidths($insurance, $creating);
        try {
            $insurance->save();
        } catch (QueryException $exception) {
            throw PatientInsuranceWriteFailure::fromDatabase($exception, $insurance, $creating) ?? $exception;
        }

        return $insurance;
    }

    /** @return Collection<int, PatientInsurance> */
    public function findAllByPatient_PatientId(int $patientId): Collection
    {
        return PatientInsurance::query()
            ->with('patient')
            ->where('patient_id', $patientId)
            ->get();
    }
}
