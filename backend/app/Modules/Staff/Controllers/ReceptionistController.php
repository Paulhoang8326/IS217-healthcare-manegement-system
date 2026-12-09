<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\ReceptionistRequest;
use App\Modules\Staff\Services\ReceptionistService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ReceptionistController
{
    public function __construct(private ReceptionistService $service) {}

    public function getAllReceptionists(Request $request): JsonResponse
    {
        return response()->json($this->service->getAll(SpringPage::fromRequest($request)));
    }

    public function getReceptionistById(string $id): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($id, 'id')));
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(ReceptionistRequest $request): JsonResponse
    {
        return response()->json($this->service->updateMe(CurrentUser::fromRequest($request)?->email, $request->validated()));
    }

    public function createReceptionist(ReceptionistRequest $request): JsonResponse
    {
        return response()->json($this->service->create($request->validated()), 201);
    }

    public function updateReceptionist(string $id, ReceptionistRequest $request): JsonResponse
    {
        return response()->json($this->service->update(SpringParameters::pathLong($id, 'id'), $request->validated()));
    }

    public function deleteReceptionist(string $id): Response
    {
        $this->service->delete(SpringParameters::pathLong($id, 'id'));

        return response()->noContent();
    }
}
