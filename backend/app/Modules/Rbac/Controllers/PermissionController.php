<?php

namespace App\Modules\Rbac\Controllers;

use App\Modules\Rbac\Requests\PermissionRequest;
use App\Modules\Rbac\Services\PermissionService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class PermissionController
{
    public function __construct(private PermissionService $permissionService) {}

    public function getAll(): JsonResponse
    {
        return response()->json($this->permissionService->getAll());
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->permissionService->getById(SpringParameters::pathLong($id)));
    }

    public function create(PermissionRequest $request): JsonResponse
    {
        return response()->json($this->permissionService->create($request->validated()), 201);
    }

    public function update(string $id, PermissionRequest $request): JsonResponse
    {
        return response()->json($this->permissionService->update(SpringParameters::pathLong($id), $request->validated()));
    }

    public function delete(string $id): Response
    {
        $this->permissionService->delete(SpringParameters::pathLong($id));

        return response()->noContent();
    }
}
