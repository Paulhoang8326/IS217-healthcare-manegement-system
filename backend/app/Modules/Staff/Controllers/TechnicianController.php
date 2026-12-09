<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\TechnicianRequest;
use App\Modules\Staff\Services\TechnicianService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class TechnicianController
{
    public function __construct(private TechnicianService $service) {}

    public function getAllTechnicians(Request $request): JsonResponse
    {
        return response()->json($this->service->getAll(SpringPage::fromRequest($request)));
    }

    public function getTechnicianById(string $id): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($id, 'id')));
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(TechnicianRequest $request): JsonResponse
    {
        return response()->json($this->service->updateMe(CurrentUser::fromRequest($request)?->email, $request->validated()));
    }

    public function createTechnician(TechnicianRequest $request): JsonResponse
    {
        return response()->json($this->service->create($request->validated()), 201);
    }

    public function updateTechnician(string $id, TechnicianRequest $request): JsonResponse
    {
        return response()->json($this->service->update(SpringParameters::pathLong($id, 'id'), $request->validated()));
    }

    public function deleteTechnician(string $id): Response
    {
        $this->service->delete(SpringParameters::pathLong($id, 'id'));

        return response()->noContent();
    }
}
