<?php

namespace App\Modules\Facility\Controllers;

use App\Modules\Facility\Requests\BranchRequest;
use App\Modules\Facility\Services\BranchService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class BranchController
{
    public function __construct(private BranchService $branchService) {}

    public function getAll(): JsonResponse
    {
        return response()->json($this->branchService->getAll());
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->branchService->getById(SpringParameters::pathLong($id)));
    }

    public function create(BranchRequest $request): JsonResponse
    {
        return response()->json($this->branchService->create($request->validated()), 201);
    }

    public function update(string $id, BranchRequest $request): JsonResponse
    {
        return response()->json($this->branchService->update(SpringParameters::pathLong($id), $request->validated()));
    }

    public function delete(string $id): Response
    {
        $this->branchService->delete(SpringParameters::pathLong($id));

        return response()->noContent();
    }
}
