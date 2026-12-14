<?php

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Requests\SpecialtyRequest;
use App\Modules\Catalog\Services\SpecialtyService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class SpecialtyController
{
    public function __construct(private SpecialtyService $specialtyService) {}

    public function create(SpecialtyRequest $request, RoleMiddleware $roles): Response
    {
        return $roles->handle($request, fn () => response()->json(
            $this->specialtyService->create($request->validated()), 201,
        ), 'hasAuthority', 'ROLE_ADMIN');
    }

    public function getAll(): JsonResponse
    {
        return response()->json($this->specialtyService->getAll());
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->specialtyService->getById(SpringParameters::pathLong($id)));
    }

    public function update(string $id, SpecialtyRequest $request): JsonResponse
    {
        return response()->json($this->specialtyService->update(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deactivate(string $id): JsonResponse
    {
        return response()->json($this->specialtyService->deactivate(SpringParameters::pathLong($id)));
    }
}
