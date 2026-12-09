<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\AdministratorRequest;
use App\Modules\Staff\Services\AdministratorService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdministratorController
{
    public function __construct(private AdministratorService $service) {}

    public function getAll(Request $request): JsonResponse
    {
        return response()->json($this->service->getAll(SpringPage::fromRequest($request)));
    }

    public function getById(string $adminId): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($adminId, 'adminId')));
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(AdministratorRequest $request): JsonResponse
    {
        return response()->json($this->service->updateMe(CurrentUser::fromRequest($request)?->email, $request->validated()));
    }

    public function create(AdministratorRequest $request): JsonResponse
    {
        return response()->json($this->service->create($request->validated()), 201);
    }

    public function update(string $adminId, AdministratorRequest $request): JsonResponse
    {
        return response()->json($this->service->update(SpringParameters::pathLong($adminId, 'adminId'), $request->validated()));
    }

    public function delete(string $adminId): Response
    {
        $this->service->delete(SpringParameters::pathLong($adminId, 'adminId'));

        return response()->noContent();
    }
}
