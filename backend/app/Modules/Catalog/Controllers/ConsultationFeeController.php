<?php

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Requests\ConsultationFeeRequest;
use App\Modules\Catalog\Services\ConsultationFeeService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;

class ConsultationFeeController
{
    public function __construct(private ConsultationFeeService $consultationFeeService) {}

    public function create(ConsultationFeeRequest $request): JsonResponse
    {
        return response()->json($this->consultationFeeService->create($request->validated()), 201);
    }

    public function getAll(): JsonResponse
    {
        return response()->json($this->consultationFeeService->getAll());
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->consultationFeeService->getById(SpringParameters::pathLong($id)));
    }

    public function update(string $id, ConsultationFeeRequest $request): JsonResponse
    {
        return response()->json($this->consultationFeeService->update(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deactivate(string $id): JsonResponse
    {
        return response()->json($this->consultationFeeService->deactivate(SpringParameters::pathLong($id)));
    }
}
