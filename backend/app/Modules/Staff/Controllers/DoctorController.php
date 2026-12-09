<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\DoctorRequest;
use App\Modules\Staff\Services\DoctorService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DoctorController
{
    public function __construct(private DoctorService $service) {}

    public function getAll(Request $request): JsonResponse
    {
        return response()->json($this->service->getAll(SpringPage::fromRequest($request)));
    }

    public function getById(string $doctorId): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($doctorId, 'doctorId')));
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(DoctorRequest $request): JsonResponse
    {
        return response()->json($this->service->updateMe(CurrentUser::fromRequest($request)?->email, $request->validated()));
    }

    public function create(DoctorRequest $request): JsonResponse
    {
        return response()->json($this->service->create($request->validated()), 201);
    }

    public function update(string $doctorId, DoctorRequest $request): JsonResponse
    {
        return response()->json($this->service->update(SpringParameters::pathLong($doctorId, 'doctorId'), $request->validated()));
    }

    public function delete(string $doctorId): Response
    {
        $this->service->delete(SpringParameters::pathLong($doctorId, 'doctorId'));

        return response()->noContent();
    }
}
