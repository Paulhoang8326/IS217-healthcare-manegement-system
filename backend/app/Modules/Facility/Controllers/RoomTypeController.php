<?php

namespace App\Modules\Facility\Controllers;

use App\Modules\Facility\Requests\RoomTypeRequest;
use App\Modules\Facility\Services\RoomTypeService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class RoomTypeController
{
    public function __construct(private RoomTypeService $roomTypeService) {}

    public function getAllRoomTypes(): JsonResponse
    {
        return response()->json($this->roomTypeService->getAllRoomTypes());
    }

    public function getRoomTypeById(string $id): JsonResponse
    {
        return response()->json($this->roomTypeService->getRoomTypeById(SpringParameters::pathLong($id)));
    }

    public function createRoomType(RoomTypeRequest $request): JsonResponse
    {
        return response()->json($this->roomTypeService->createRoomType($request->validated()), 201);
    }

    public function updateRoomType(string $id, RoomTypeRequest $request): JsonResponse
    {
        return response()->json($this->roomTypeService->updateRoomType(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deleteRoomType(string $id): Response
    {
        $this->roomTypeService->deleteRoomType(SpringParameters::pathLong($id));

        return response()->noContent();
    }
}
