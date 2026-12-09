<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\PharmacistRequest;
use App\Modules\Staff\Services\PharmacistService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class PharmacistController
{
    public function __construct(private PharmacistService $service) {}

    public function getAllPharmacists(Request $request): JsonResponse
    {
        return response()->json($this->service->getAll(SpringPage::fromRequest($request)));
    }

    public function getPharmacistById(string $id): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($id, 'id')));
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(PharmacistRequest $request): JsonResponse
    {
        return response()->json($this->service->updateMe(CurrentUser::fromRequest($request)?->email, $request->validated()));
    }

    public function createPharmacist(PharmacistRequest $request): JsonResponse
    {
        return response()->json($this->service->create($request->validated()), 201);
    }

    public function updatePharmacist(string $id, PharmacistRequest $request): JsonResponse
    {
        return response()->json($this->service->update(SpringParameters::pathLong($id, 'id'), $request->validated()));
    }

    public function deletePharmacist(string $id): Response
    {
        $this->service->delete(SpringParameters::pathLong($id, 'id'));

        return response()->noContent();
    }
}
