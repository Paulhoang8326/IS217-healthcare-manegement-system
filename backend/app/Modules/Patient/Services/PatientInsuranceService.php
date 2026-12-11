<?php

namespace App\Modules\Patient\Services;

use App\Models\PatientInsurance;
use App\Modules\Patient\Repositories\PatientInsuranceRepository;
use App\Modules\Patient\Repositories\PatientRepository;
use App\Modules\Patient\Resources\PatientInsuranceResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class PatientInsuranceService
{
    public function __construct(
        private PatientInsuranceRepository $patientInsuranceRepository,
        private PatientRepository $patientRepository,
    ) {}

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $patient = $this->patientRepository->findById($request['patientId'])
                ?? throw new ResourceNotFoundException('Không tìm thấy bệnh nhân với id: '.$request['patientId']);

            if ($patient->is_active !== 1) {
                throw new ResourceNotFoundException('Bệnh nhân không hoạt động với id: '.$request['patientId']);
            }

            if ($this->patientInsuranceRepository->existsByInsuranceNum($request['insuranceNum'])) {
                throw new DuplicateResourceException('Số bảo hiểm đã tồn tại: '.$request['insuranceNum']);
            }

            $status = $request['status'] ?? 'ACTIVE';
            if ($status === 'ACTIVE'
                && $this->patientInsuranceRepository->existsByPatient_PatientIdAndStatus($request['patientId'], 'ACTIVE')) {
                throw new BusinessException('Patient already has an active insurance');
            }

            $insurance = PatientInsuranceResponse::toEntity($request);
            $insurance->status = $status;
            $insurance->patient()->associate($patient);

            return PatientInsuranceResponse::toResponse($this->patientInsuranceRepository->save($insurance));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $insurance = $this->findOrThrow($id);

            if ($request['insuranceNum'] !== null
                && $this->patientInsuranceRepository->existsByInsuranceNumAndPatientInsuranceIdNot($request['insuranceNum'], $id)) {
                throw new DuplicateResourceException('Số bảo hiểm đã tồn tại: '.$request['insuranceNum']);
            }

            if ($request['status'] === 'ACTIVE' && $insurance->status !== 'ACTIVE') {
                $patientId = $insurance->patient->patient_id;
                if ($this->patientInsuranceRepository->existsByPatient_PatientIdAndStatus($patientId, 'ACTIVE')) {
                    throw new BusinessException('Patient already has an active insurance');
                }
            }

            PatientInsuranceResponse::updateEntityFromRequest($request, $insurance);

            return PatientInsuranceResponse::toResponse($this->patientInsuranceRepository->save($insurance));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id): void {
            $this->findOrThrow($id);
            $this->patientInsuranceRepository->deleteById($id);
        });
    }

    public function getByPatientId(int $patientId): array
    {
        if (! $this->patientRepository->existsById($patientId)) {
            throw new ResourceNotFoundException('Không tìm thấy bệnh nhân với id: '.$patientId);
        }

        return $this->patientInsuranceRepository->findAllByPatient_PatientId($patientId)
            ->map(fn (PatientInsurance $insurance) => PatientInsuranceResponse::toResponse($insurance))
            ->values()
            ->all();
    }

    private function findOrThrow(int $id): PatientInsurance
    {
        return $this->patientInsuranceRepository->findById($id)
            ?? throw new ResourceNotFoundException('Không tìm thấy bảo hiểm với id: '.$id);
    }
}
