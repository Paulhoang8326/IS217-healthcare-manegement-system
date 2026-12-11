<?php

namespace App\Modules\Pharmacy\Controllers;

use App\Modules\Pharmacy\Requests\MedicineLotRequest;
use App\Modules\Pharmacy\Services\MedicineLotService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MedicineLotController
{
    public function __construct(private MedicineLotService $medicineLotService) {}

    public function getAllMedicineLots(Request $request): JsonResponse
    {
        $medicineId = SpringParameters::queryLong($request, 'medicineId');

        return response()->json($this->medicineLotService->getAllMedicineLots($medicineId));
    }

    public function getMedicineLotById(string $id): JsonResponse
    {
        return response()->json($this->medicineLotService->getMedicineLotById(SpringParameters::pathLong($id)));
    }

    public function createMedicineLot(MedicineLotRequest $request): JsonResponse
    {
        return response()->json($this->medicineLotService->createMedicineLot($request->validated()), 201);
    }

    public function updateMedicineLot(string $id, MedicineLotRequest $request): JsonResponse
    {
        return response()->json(
            $this->medicineLotService->updateMedicineLot(SpringParameters::pathLong($id), $request->validated())
        );
    }

    public function deactivateMedicineLot(string $id): JsonResponse
    {
        return response()->json($this->medicineLotService->deactivateMedicineLot(SpringParameters::pathLong($id)));
    }
}
