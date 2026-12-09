<?php

namespace App\Modules\Facility\Controllers;

use App\Modules\Facility\Requests\BedRequest;
use App\Modules\Facility\Services\BedService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class BedController
{
    public function __construct(private BedService $bedService) {}

    public function getBedsByRoom(string $roomId): JsonResponse
    {
        return response()->json($this->bedService->getBedsByRoom(SpringParameters::pathLong($roomId, 'roomId')));
    }

    public function addBed(string $roomId, BedRequest $request): JsonResponse
    {
        return response()->json($this->bedService->addBed(SpringParameters::pathLong($roomId, 'roomId'), $request->validated()), 201);
    }

    public function updateBed(string $id, BedRequest $request): JsonResponse
    {
        return response()->json($this->bedService->updateBed(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deleteBed(string $id): Response
    {
        $this->bedService->deleteBed(SpringParameters::pathLong($id));

        return response()->noContent();
    }
}
