<?php

namespace App\Modules\Pharmacy\Services;

use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Modules\Pharmacy\Repositories\MedicineLotRepository;
use App\Modules\Pharmacy\Repositories\MedicineRepository;
use App\Modules\Pharmacy\Resources\MedicineLotResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class MedicineLotService
{
    public function __construct(
        private MedicineLotRepository $medicineLotRepository,
        private MedicineRepository $medicineRepository,
    ) {}

    public function getAllMedicineLots(?int $medicineId): array
    {
        $medicineLots = $medicineId === null
            ? $this->medicineLotRepository->findAllByIsActiveOrderByExpiryDateAsc(1)
            : $this->medicineLotRepository->findAllByMedicine_MedicineIdAndIsActiveOrderByExpiryDateAsc($medicineId, 1);

        return $medicineLots
            ->map(fn (MedicineLot $medicineLot) => MedicineLotResponse::toResponse($medicineLot))
            ->values()
            ->all();
    }

    public function getMedicineLotById(int $id): array
    {
        $medicineLot = $this->findActiveMedicineLotById($id);

        return MedicineLotResponse::toResponse($medicineLot);
    }

    public function createMedicineLot(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $medicine = $this->findActiveMedicineById($request['medicineId']);

            $this->validateMedicineLotRequest($request);
            $this->validateDuplicateLotNumber($request['medicineId'], $request['lotNumber'], null);

            $medicineLot = MedicineLotResponse::toEntity($request, $medicine);
            $savedMedicineLot = $this->medicineLotRepository->save($medicineLot);

            return MedicineLotResponse::toResponse($savedMedicineLot);
        });
    }

    public function updateMedicineLot(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $medicineLot = $this->findActiveMedicineLotById($id);
            $medicine = $this->findActiveMedicineById($request['medicineId']);

            $this->validateMedicineLotRequest($request);
            $this->validateDuplicateLotNumber($request['medicineId'], $request['lotNumber'], $id);

            MedicineLotResponse::updateEntityFromRequest($request, $medicineLot, $medicine);
            $updatedMedicineLot = $this->medicineLotRepository->save($medicineLot);

            return MedicineLotResponse::toResponse($updatedMedicineLot);
        });
    }

    public function deactivateMedicineLot(int $id): array
    {
        return DB::transaction(function () use ($id): array {
            $medicineLot = $this->findActiveMedicineLotById($id);

            $medicineLot->is_active = 0;
            $deactivatedMedicineLot = $this->medicineLotRepository->save($medicineLot);

            return MedicineLotResponse::toResponse($deactivatedMedicineLot);
        });
    }

    private function findActiveMedicineLotById(int $id): MedicineLot
    {
        return $this->medicineLotRepository->findByMedicineLotIdAndIsActive($id, 1)
            ?? throw new ResourceNotFoundException('Medicine lot not found with id: '.$id);
    }

    private function findActiveMedicineById(int $medicineId): Medicine
    {
        return $this->medicineRepository->findByMedicineIdAndIsActive($medicineId, 1)
            ?? throw new ResourceNotFoundException('Medicine not found with id: '.$medicineId);
    }

    private function validateMedicineLotRequest(array $request): void
    {
        if ($request['quantity'] < 0) {
            throw new BusinessException('Quantity must be greater than or equal to 0');
        }

        // QUIRK-NEW: Expired lots are allowed because expiryDate is only checked against manufacturingDate.
        if ($request['manufacturingDate'] !== null && $request['expiryDate'] <= $request['manufacturingDate']) {
            throw new BusinessException('Expiry date must be after manufacturing date');
        }
    }

    private function validateDuplicateLotNumber(int $medicineId, string $lotNumber, ?int $currentId): void
    {
        $normalizedLotNumber = trim($lotNumber, "\x00..\x20");

        // QUIRK-NEW: Duplicate lot number check spans all lots for the medicine (including inactive rows), matching uk_medicine_lot_medicine_lot_number.
        $duplicated = $currentId === null
            ? $this->medicineLotRepository->existsByMedicine_MedicineIdAndLotNumberIgnoreCase($medicineId, $normalizedLotNumber)
            : $this->medicineLotRepository->existsByMedicine_MedicineIdAndLotNumberIgnoreCaseAndMedicineLotIdNot(
                $medicineId,
                $normalizedLotNumber,
                $currentId,
            );

        if ($duplicated) {
            throw new DuplicateResourceException('Medicine lot number already exists for this medicine');
        }
    }
}
