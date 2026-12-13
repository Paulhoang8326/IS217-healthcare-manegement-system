<?php

namespace App\Modules\Rbac\Controllers;

use App\Modules\Rbac\Requests\RolePermissionRequest;
use App\Modules\Rbac\Services\RolePermissionService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class RolePermissionController
{
    public function __construct(private RolePermissionService $rolePermissionService) {}

    public function assign(RolePermissionRequest $request): JsonResponse
    {
        return response()->json($this->rolePermissionService->assign($request->validated()), 201);
    }

    public function revoke(RolePermissionRequest $request): Response
    {
        $this->rolePermissionService->revoke($request->validated());

        return response()->noContent();
    }

    public function getByRoleId(string $roleId): JsonResponse
    {
        return response()->json($this->rolePermissionService->getByRoleId(SpringParameters::pathLong($roleId, 'roleId')));
    }
}
