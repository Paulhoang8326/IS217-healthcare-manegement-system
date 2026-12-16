<?php

namespace App\Modules\Pharmacy\Services;

use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Modules\Pharmacy\Repositories\MedicineLotRepository;
use App\Modules\Pharmacy\Repositories\MedicineRepository;
use App\Modules\Pharmacy\Resources\MedicineResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class MedicineService
{
    public function __construct(
        private MedicineRepository $medicineRepository,
        private MedicineLotRepository $medicineLotRepository,
    ) {}

    public function getAllMedicines(): array
    {
        return $this->medicineRepository->findAllByIsActiveOrderByMedicineNameAsc(1)
            ->map(fn (Medicine $medicine) => MedicineResponse::toResponse($medicine))
            ->values()
            ->all();
    }

    public function getMedicineById(int $id): array
    {
        $medicine = $this->findActiveMedicineById($id);

        return MedicineResponse::toResponse($medicine);
    }

    public function createMedicine(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $this->validateDuplicateMedicineName($request['medicineName'], null);

            $medicine = MedicineResponse::toEntity($request);
            $savedMedicine = $this->medicineRepository->save($medicine);

            return MedicineResponse::toResponse($savedMedicine);
        });
    }

    public function updateMedicine(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $medicine = $this->findActiveMedicineById($id);

            $this->validateDuplicateMedicineName($request['medicineName'], $id);

            MedicineResponse::updateEntityFromRequest($request, $medicine);
            $updatedMedicine = $this->medicineRepository->save($medicine);

            return MedicineResponse::toResponse($updatedMedicine);
        });
    }

    public function deactivateMedicine(int $id): array
    {
        return DB::transaction(function () use ($id): array {
            $medicine = $this->findActiveMedicineById($id);

            // QUIRK-NEW: Deactivation blocks when total active lot stock > 10, including expired active lots, and does not deactivate lots.
            $activeLots = $this->medicineLotRepository->findAllByMedicineIdAndIsActiveForUpdate($id, 1);
            $totalStock = $activeLots->sum(fn (MedicineLot $lot): int => (int) $lot->quantity);

            if ($totalStock > 10) {
                throw new BusinessException(
                    "Không thể ngừng kinh doanh thuốc này vì số lượng tồn kho ({$totalStock} đơn vị) lớn hơn mức cho phép (<= 10 đơn vị)"
                );
            }

            $medicine->is_active = 0;
            $deactivatedMedicine = $this->medicineRepository->save($medicine);

            return MedicineResponse::toResponse($deactivatedMedicine);
        });
    }

    private function findActiveMedicineById(int $id): Medicine
    {
        return $this->medicineRepository->findByMedicineIdAndIsActive($id, 1)
            ?? throw new ResourceNotFoundException('Medicine not found with id: '.$id);
    }

    private function validateDuplicateMedicineName(string $medicineName, ?int $currentId): void
    {
        $normalizedName = trim($medicineName, "\x00..\x20");

        // QUIRK-NEW: Duplicate name check spans all medicines (including inactive rows), matching uk_medicine_name.
        $duplicated = $currentId === null
            ? $this->medicineRepository->existsByMedicineNameIgnoreCase($normalizedName)
            : $this->medicineRepository->existsByMedicineNameIgnoreCaseAndMedicineIdNot($normalizedName, $currentId);

        if ($duplicated) {
            throw new DuplicateResourceException('Medicine name already exists');
        }
    }
}
