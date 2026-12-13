<?php

namespace App\Modules\Catalog\Services;

use App\Models\Specialty;
use App\Modules\Catalog\Repositories\SpecialtyRepository;
use App\Modules\Catalog\Resources\SpecialtyResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\JavaDate;
use Illuminate\Support\Facades\DB;

class SpecialtyService
{
    public function __construct(private SpecialtyRepository $specialtyRepository) {}

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $this->validateDuplicates($request, null);

            return SpecialtyResponse::toResponse(
                $this->specialtyRepository->save(SpecialtyResponse::toEntity($request))
            );
        });
    }

    public function getAll(): array
    {
        return $this->specialtyRepository->findAllByOrderBySpecialtyNameAsc()
            ->map(fn (Specialty $specialty) => SpecialtyResponse::toResponse($specialty))
            ->values()
            ->all();
    }

    public function getById(int $specialtyId): array
    {
        return SpecialtyResponse::toResponse($this->findOrThrow($specialtyId));
    }

    public function update(int $specialtyId, array $request): array
    {
        return DB::transaction(function () use ($specialtyId, $request): array {
            $specialty = $this->findOrThrow($specialtyId);
            $this->validateDuplicates($request, $specialtyId);
            SpecialtyResponse::updateEntityFromRequest($request, $specialty);

            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $responseUpdatedAt = JavaDate::localDateTime($specialty->getAttribute('updated_at'));
            $response = SpecialtyResponse::toResponse($this->specialtyRepository->save($specialty));
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    public function deactivate(int $specialtyId): array
    {
        return DB::transaction(function () use ($specialtyId): array {
            $specialty = $this->findOrThrow($specialtyId);
            $specialty->is_active = 0;

            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $responseUpdatedAt = JavaDate::localDateTime($specialty->getAttribute('updated_at'));
            $response = SpecialtyResponse::toResponse($this->specialtyRepository->save($specialty));
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    private function findOrThrow(int $specialtyId): Specialty
    {
        return $this->specialtyRepository->findById($specialtyId)
            ?? throw new ResourceNotFoundException('Specialty not found with id: '.$specialtyId);
    }

    private function validateDuplicates(array $request, ?int $specialtyId): void
    {
        $specialtyCode = trim($request['specialtyCode'], "\x00..\x20");
        $specialtyName = trim($request['specialtyName'], "\x00..\x20");

        $duplicatedCode = $specialtyId === null
            ? $this->specialtyRepository->existsBySpecialtyCodeIgnoreCase($specialtyCode)
            : $this->specialtyRepository->existsBySpecialtyCodeIgnoreCaseAndSpecialtyIdNot($specialtyCode, $specialtyId);
        if ($duplicatedCode) {
            throw new DuplicateResourceException('Specialty code already exists');
        }

        $duplicatedName = $specialtyId === null
            ? $this->specialtyRepository->existsBySpecialtyNameIgnoreCase($specialtyName)
            : $this->specialtyRepository->existsBySpecialtyNameIgnoreCaseAndSpecialtyIdNot($specialtyName, $specialtyId);
        if ($duplicatedName) {
            throw new DuplicateResourceException('Specialty name already exists');
        }
    }
}
