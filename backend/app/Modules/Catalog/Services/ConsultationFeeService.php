<?php

namespace App\Modules\Catalog\Services;

use App\Models\ConsultationFee;
use App\Models\Specialty;
use App\Modules\Catalog\Repositories\ConsultationFeeRepository;
use App\Modules\Catalog\Repositories\SpecialtyRepository;
use App\Modules\Catalog\Resources\ConsultationFeeResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\JavaDate;
use Illuminate\Support\Facades\DB;

class ConsultationFeeService
{
    public function __construct(
        private ConsultationFeeRepository $consultationFeeRepository,
        private SpecialtyRepository $specialtyRepository,
    ) {}

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $specialty = $this->findActiveSpecialtyOrThrow($request['specialtyId']);
            $this->validateDuplicates($request, null);

            $consultationFee = ConsultationFeeResponse::toEntity($request);
            $this->setSpecialty($consultationFee, $specialty);

            return ConsultationFeeResponse::toResponse($this->consultationFeeRepository->save($consultationFee));
        });
    }

    public function getAll(): array
    {
        // QUIRK-NEW: ConsultationFee getAll orders by the legacy specialty text column, not specialty_id, so renaming a specialty does not change the order.
        return $this->consultationFeeRepository->findAllByOrderBySpecialtyAscFeeNameAsc()
            ->map(fn (ConsultationFee $consultationFee) => ConsultationFeeResponse::toResponse($consultationFee))
            ->values()
            ->all();
    }

    public function getById(int $feeId): array
    {
        return ConsultationFeeResponse::toResponse($this->findOrThrow($feeId));
    }

    public function update(int $feeId, array $request): array
    {
        return DB::transaction(function () use ($feeId, $request): array {
            $consultationFee = $this->findOrThrow($feeId);
            $specialty = $this->findActiveSpecialtyOrThrow($request['specialtyId']);
            $this->validateDuplicates($request, $feeId);

            ConsultationFeeResponse::updateEntityFromRequest($request, $consultationFee);
            $this->setSpecialty($consultationFee, $specialty);

            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $responseUpdatedAt = JavaDate::localDateTime($consultationFee->getAttribute('updated_at'));
            $response = ConsultationFeeResponse::toResponse($this->consultationFeeRepository->save($consultationFee));
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    public function deactivate(int $feeId): array
    {
        return DB::transaction(function () use ($feeId): array {
            $consultationFee = $this->findOrThrow($feeId);
            $consultationFee->is_active = 0;

            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $responseUpdatedAt = JavaDate::localDateTime($consultationFee->getAttribute('updated_at'));
            $response = ConsultationFeeResponse::toResponse($this->consultationFeeRepository->save($consultationFee));
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    private function findOrThrow(int $feeId): ConsultationFee
    {
        return $this->consultationFeeRepository->findById($feeId)
            ?? throw new ResourceNotFoundException('Consultation fee not found with id: '.$feeId);
    }

    private function validateDuplicates(array $request, ?int $feeId): void
    {
        $feeCode = trim($request['feeCode'], "\x00..\x20");

        $duplicatedFeeCode = $feeId === null
            ? $this->consultationFeeRepository->existsByFeeCodeIgnoreCase($feeCode)
            : $this->consultationFeeRepository->existsByFeeCodeIgnoreCaseAndFeeIdNot($feeCode, $feeId);
        if ($duplicatedFeeCode) {
            throw new DuplicateResourceException('Consultation fee code already exists');
        }
    }

    private function findActiveSpecialtyOrThrow(int $specialtyId): Specialty
    {
        $specialty = $this->specialtyRepository->findById($specialtyId)
            ?? throw new ResourceNotFoundException('Specialty not found with id: '.$specialtyId);
        if (! $specialty->isActive()) {
            throw new ResourceNotFoundException('Specialty not found with id: '.$specialtyId);
        }

        return $specialty;
    }

    private function setSpecialty(ConsultationFee $consultationFee, Specialty $specialty): void
    {
        $consultationFee->specialty_id = $specialty->specialty_id;
        $consultationFee->specialty = $specialty->specialty_name;
        $consultationFee->setRelation('specialtyRef', $specialty);
    }
}
