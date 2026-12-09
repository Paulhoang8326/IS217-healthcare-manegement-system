<?php

namespace App\Modules\Facility\Controllers;

use App\Modules\Facility\Requests\RoomRequest;
use App\Modules\Facility\Services\RoomService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RoomController
{
    public function __construct(private RoomService $roomService) {}

    public function getAllRooms(Request $request): JsonResponse
    {
        return response()->json($this->roomService->getAllRooms(SpringParameters::queryLong($request, 'roomTypeId')));
    }

    public function getRoomById(string $id): JsonResponse
    {
        return response()->json($this->roomService->getRoomById(SpringParameters::pathLong($id)));
    }

    public function createRoom(RoomRequest $request): JsonResponse
    {
        return response()->json($this->roomService->createRoom($request->validated()), 201);
    }

    public function updateRoom(string $id, RoomRequest $request): JsonResponse
    {
        return response()->json($this->roomService->updateRoom(SpringParameters::pathLong($id), $request->validated()));
    }

    public function deleteRoom(string $id): Response
    {
        $this->roomService->deleteRoom(SpringParameters::pathLong($id));

        return response()->noContent();
    }
}
