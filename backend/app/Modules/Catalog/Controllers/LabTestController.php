<?php

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Requests\LabTestRequest;
use App\Modules\Catalog\Services\LabTestService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;

class LabTestController
{
    public function __construct(private LabTestService $labTestService) {}

    public function getAllLabTests(): JsonResponse
    {
        return response()->json($this->labTestService->getAllLabTests());
    }

    public function getLabTestById(string $id): JsonResponse
    {
        return response()->json($this->labTestService->getLabTestById(SpringParameters::pathLong($id)));
    }

    public function createLabTest(LabTestRequest $request): JsonResponse
    {
        return response()->json($this->labTestService->createLabTest($request->validated()), 201);
    }

    public function updateLabTest(string $id, LabTestRequest $request): JsonResponse
    {
        return response()->json($this->labTestService->updateLabTest(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deactivateLabTest(string $id): JsonResponse
    {
        return response()->json($this->labTestService->deactivateLabTest(SpringParameters::pathLong($id)));
    }
}
