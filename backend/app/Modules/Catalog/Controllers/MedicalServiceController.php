<?php

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Requests\MedicalServiceRequest;
use App\Modules\Catalog\Services\MedicalServiceService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;

class MedicalServiceController
{
    public function __construct(private MedicalServiceService $medicalServiceService) {}

    public function getAllMedicalServices(): JsonResponse
    {
        return response()->json($this->medicalServiceService->getAllMedicalServices());
    }

    public function getMedicalServiceById(string $id): JsonResponse
    {
        return response()->json($this->medicalServiceService->getMedicalServiceById(SpringParameters::pathLong($id)));
    }

    public function createMedicalService(MedicalServiceRequest $request): JsonResponse
    {
        return response()->json($this->medicalServiceService->createMedicalService($request->validated()), 201);
    }

    public function updateMedicalService(string $id, MedicalServiceRequest $request): JsonResponse
    {
        return response()->json($this->medicalServiceService->updateMedicalService(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deactivateMedicalService(string $id): JsonResponse
    {
        return response()->json($this->medicalServiceService->deactivateMedicalService(SpringParameters::pathLong($id)));
    }
}
