<?php

namespace App\Modules\Catalog\Services;

use App\Models\MedicalService;
use App\Modules\Catalog\Repositories\MedicalServiceRepository;
use App\Modules\Catalog\Resources\MedicalServiceResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class MedicalServiceService
{
    public function __construct(private MedicalServiceRepository $medicalServiceRepository) {}

    public function getAllMedicalServices(): array
    {
        return $this->medicalServiceRepository->findAllByIsActiveOrderByMedicalServiceNameAsc(1)
            ->map(fn (MedicalService $medicalService) => MedicalServiceResponse::toResponse($medicalService))
            ->values()
            ->all();
    }

    public function getMedicalServiceById(int $id): array
    {
        $medicalService = $this->findActiveMedicalServiceById($id);

        return MedicalServiceResponse::toResponse($medicalService);
    }

    public function createMedicalService(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $this->validateDuplicateMedicalServiceName($request['medicalServiceName'], null);

            $medicalService = MedicalServiceResponse::toEntity($request);
            $savedMedicalService = $this->medicalServiceRepository->save($medicalService);

            return MedicalServiceResponse::toResponse($savedMedicalService);
        });
    }

    public function updateMedicalService(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $medicalService = $this->findActiveMedicalServiceById($id);

            $this->validateDuplicateMedicalServiceName($request['medicalServiceName'], $id);

            MedicalServiceResponse::updateEntityFromRequest($request, $medicalService);
            $updatedMedicalService = $this->medicalServiceRepository->save($medicalService);

            return MedicalServiceResponse::toResponse($updatedMedicalService);
        });
    }

    public function deactivateMedicalService(int $id): array
    {
        return DB::transaction(function () use ($id): array {
            $medicalService = $this->findActiveMedicalServiceById($id);

            $medicalService->is_active = 0;
            $deactivatedMedicalService = $this->medicalServiceRepository->save($medicalService);

            return MedicalServiceResponse::toResponse($deactivatedMedicalService);
        });
    }

    private function findActiveMedicalServiceById(int $id): MedicalService
    {
        return $this->medicalServiceRepository->findByMedServiceIdAndIsActive($id, 1)
            ?? throw new ResourceNotFoundException('Medical service not found with id: '.$id);
    }

    private function validateDuplicateMedicalServiceName(string $medicalServiceName, ?int $currentId): void
    {
        $normalizedName = trim($medicalServiceName, "\x00..\x20");

        // QUIRK-NEW: Duplicate name check spans all medical services including inactive rows.
        $duplicated = $currentId === null
            ? $this->medicalServiceRepository->existsByMedicalServiceNameIgnoreCase($normalizedName)
            : $this->medicalServiceRepository->existsByMedicalServiceNameIgnoreCaseAndMedServiceIdNot($normalizedName, $currentId);

        if ($duplicated) {
            throw new DuplicateResourceException('Medical service name already exists');
        }
    }
}
