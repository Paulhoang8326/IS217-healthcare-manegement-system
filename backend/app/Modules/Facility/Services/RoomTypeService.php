<?php

namespace App\Modules\Facility\Services;

use App\Models\RoomType;
use App\Modules\Facility\Repositories\RoomRepository;
use App\Modules\Facility\Repositories\RoomTypeRepository;
use App\Modules\Facility\Resources\RoomTypeResponse;
use RuntimeException;

class RoomTypeService
{
    public function __construct(
        private RoomTypeRepository $roomTypeRepository,
        private RoomRepository $roomRepository,
    ) {}

    public function getAllRoomTypes(): array
    {
        return $this->roomTypeRepository->findAll()
            ->map(fn (RoomType $roomType) => RoomTypeResponse::toResponse($roomType))
            ->values()->all();
    }

    public function getRoomTypeById(int $id): array
    {
        // QUIRK-NEW [QN-01]: not-found and duplicate errors in this service are plain RuntimeException, so they return 500.
        $roomType = $this->roomTypeRepository->findById($id)
            ?? throw new RuntimeException('Room type not found with id: '.$id);

        return RoomTypeResponse::toResponse($roomType);
    }

    public function createRoomType(array $request): array
    {
        if ($this->roomTypeRepository->existsByRoomTypeName($request['roomTypeName'])) {
            throw new RuntimeException('Room type name already exists: '.$request['roomTypeName']);
        }
        $roomType = new RoomType;
        $roomType->room_type_name = $request['roomTypeName'];

        return RoomTypeResponse::toResponse($this->roomTypeRepository->save($roomType));
    }

    public function updateRoomType(int $id, array $request): array
    {
        $existing = $this->roomTypeRepository->findById($id)
            ?? throw new RuntimeException('Room type not found with id: '.$id);
        if ($this->roomTypeRepository->existsByRoomTypeNameAndRoomTypeIdNot($request['roomTypeName'], $id)) {
            throw new RuntimeException('Room type name already exists: '.$request['roomTypeName']);
        }
        $existing->room_type_name = $request['roomTypeName'];

        return RoomTypeResponse::toResponse($this->roomTypeRepository->save($existing));
    }

    public function deleteRoomType(int $id): void
    {
        $this->roomTypeRepository->findById($id)
            ?? throw new RuntimeException('Room type not found with id: '.$id);
        if ($this->roomRepository->existsByRoomType_RoomTypeId($id)) {
            throw new RuntimeException('Cannot delete room type: There are rooms currently using this room type.');
        }
        $this->roomTypeRepository->deleteById($id);
    }
}
