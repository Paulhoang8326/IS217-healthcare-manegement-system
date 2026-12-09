<?php

namespace App\Modules\Catalog\Services;

use App\Models\LabTest;
use App\Modules\Catalog\Repositories\LabTestRepository;
use App\Modules\Catalog\Resources\LabTestResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class LabTestService
{
    public function __construct(private LabTestRepository $labTestRepository) {}

    public function getAllLabTests(): array
    {
        return $this->labTestRepository->findAllByIsActiveOrderByLabTestNameAsc(1)
            ->map(fn (LabTest $labTest) => LabTestResponse::toResponse($labTest))
            ->values()
            ->all();
    }

    public function getLabTestById(int $id): array
    {
        $labTest = $this->findActiveLabTestById($id);

        return LabTestResponse::toResponse($labTest);
    }

    public function createLabTest(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $this->validateDuplicateLabTestName($request['labTestName'], null);

            $labTest = LabTestResponse::toEntity($request);
            $savedLabTest = $this->labTestRepository->save($labTest);

            return LabTestResponse::toResponse($savedLabTest);
        });
    }

    public function updateLabTest(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $labTest = $this->findActiveLabTestById($id);

            $this->validateDuplicateLabTestName($request['labTestName'], $id);

            LabTestResponse::updateEntityFromRequest($request, $labTest);
            $updatedLabTest = $this->labTestRepository->save($labTest);

            return LabTestResponse::toResponse($updatedLabTest);
        });
    }

    public function deactivateLabTest(int $id): array
    {
        return DB::transaction(function () use ($id): array {
            $labTest = $this->findActiveLabTestById($id);

            $labTest->is_active = 0;
            $deactivatedLabTest = $this->labTestRepository->save($labTest);

            return LabTestResponse::toResponse($deactivatedLabTest);
        });
    }

    private function findActiveLabTestById(int $id): LabTest
    {
        return $this->labTestRepository->findByLabTestIdAndIsActive($id, 1)
            ?? throw new ResourceNotFoundException('Lab test not found with id: '.$id);
    }

    private function validateDuplicateLabTestName(string $labTestName, ?int $currentId): void
    {
        $normalizedName = trim($labTestName, "\x00..\x20");

        // QUIRK-NEW: Duplicate name check spans all lab tests including inactive rows.
        $duplicated = $currentId === null
            ? $this->labTestRepository->existsByLabTestNameIgnoreCase($normalizedName)
            : $this->labTestRepository->existsByLabTestNameIgnoreCaseAndLabTestIdNot($normalizedName, $currentId);

        if ($duplicated) {
            throw new DuplicateResourceException('Lab test name already exists');
        }
    }
}
