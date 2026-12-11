<?php

namespace App\Modules\Rbac\Controllers;

use App\Modules\Rbac\Requests\RoleRequest;
use App\Modules\Rbac\Services\RoleService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class RoleController
{
    public function __construct(private RoleService $roleService) {}

    public function getAll(): JsonResponse
    {
        return response()->json($this->roleService->getAll());
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->roleService->getById(SpringParameters::pathLong($id)));
    }

    public function create(RoleRequest $request): JsonResponse
    {
        return response()->json($this->roleService->create($request->validated()), 201);
    }

    public function update(string $id, RoleRequest $request): JsonResponse
    {
        return response()->json($this->roleService->update(SpringParameters::pathLong($id), $request->validated()));
    }

    public function delete(string $id): Response
    {
        $this->roleService->delete(SpringParameters::pathLong($id));

        return response()->noContent();
    }
}
