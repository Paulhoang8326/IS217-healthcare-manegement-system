<?php

namespace App\Modules\Catalog\Repositories;

use App\Models\MedicalService;
use Illuminate\Database\Eloquent\Collection;

class MedicalServiceRepository
{
    /** @return Collection<int, MedicalService> */
    public function findAllByIsActiveOrderByMedicalServiceNameAsc(int $isActive): Collection
    {
        return MedicalService::where('is_active', $isActive)
            ->orderBy('medical_service_name', 'asc')
            ->get();
    }

    public function findByMedServiceIdAndIsActive(int $medServiceId, int $isActive): ?MedicalService
    {
        return MedicalService::where('med_service_id', $medServiceId)
            ->where('is_active', $isActive)
            ->first();
    }

    public function existsByMedicalServiceNameIgnoreCase(string $medicalServiceName): bool
    {
        return MedicalService::whereRaw('UPPER(medical_service_name) = UPPER(?)', [$medicalServiceName])->exists();
    }

    public function existsByMedicalServiceNameIgnoreCaseAndMedServiceIdNot(string $medicalServiceName, int $medServiceId): bool
    {
        return MedicalService::whereRaw('UPPER(medical_service_name) = UPPER(?)', [$medicalServiceName])
            ->where('med_service_id', '<>', $medServiceId)
            ->exists();
    }

    public function save(MedicalService $medicalService): MedicalService
    {
        $medicalService->save();

        return $medicalService;
    }
}
