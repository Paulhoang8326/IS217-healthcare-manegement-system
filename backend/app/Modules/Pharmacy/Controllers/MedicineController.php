<?php

namespace App\Modules\Pharmacy\Controllers;

use App\Modules\Pharmacy\Requests\MedicineRequest;
use App\Modules\Pharmacy\Services\MedicineService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;

class MedicineController
{
    public function __construct(private MedicineService $medicineService) {}

    public function getAllMedicines(): JsonResponse
    {
        return response()->json($this->medicineService->getAllMedicines());
    }

    public function getMedicineById(string $id): JsonResponse
    {
        return response()->json($this->medicineService->getMedicineById(SpringParameters::pathLong($id)));
    }

    public function createMedicine(MedicineRequest $request): JsonResponse
    {
        return response()->json($this->medicineService->createMedicine($request->validated()), 201);
    }

    public function updateMedicine(string $id, MedicineRequest $request): JsonResponse
    {
        return response()->json($this->medicineService->updateMedicine(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deactivateMedicine(string $id): JsonResponse
    {
        return response()->json($this->medicineService->deactivateMedicine(SpringParameters::pathLong($id)));
    }
}
