<?php

namespace App\Modules\Facility\Services;

use App\Models\Room;
use App\Models\RoomType;
use App\Modules\Facility\Repositories\BedRepository;
use App\Modules\Facility\Repositories\BranchRepository;
use App\Modules\Facility\Repositories\RoomRepository;
use App\Modules\Facility\Repositories\RoomTypeRepository;
use App\Modules\Facility\Repositories\SpecialtyRepository;
use App\Modules\Facility\Resources\RoomResponse;
use App\Shared\Exceptions\BusinessException;
use RuntimeException;

class RoomService
{
    public function __construct(
        private RoomRepository $roomRepository,
        private RoomTypeRepository $roomTypeRepository,
        private BranchRepository $branchRepository,
        private BedRepository $bedRepository,
        private SpecialtyRepository $specialtyRepository,
    ) {}

    public function getAllRooms(?int $roomTypeId): array
    {
        $rooms = $roomTypeId !== null
            ? $this->roomRepository->findByRoomType_RoomTypeId($roomTypeId)
            : $this->roomRepository->findAll();

        return $rooms->map(fn (Room $room) => RoomResponse::toResponse($room))->values()->all();
    }

    public function getRoomById(int $id): array
    {
        // QUIRK-NEW [QN-22]: missing room/roomType/branch and duplicate roomCode are RuntimeException (500), only specialty checks are BusinessException (400).
        $room = $this->roomRepository->findById($id)
            ?? throw new RuntimeException('Room not found with id: '.$id);

        return RoomResponse::toResponse($room);
    }

    public function createRoom(array $request): array
    {
        if ($this->roomRepository->existsByRoomCode($request['roomCode'])) {
            throw new RuntimeException('Room code already exists: '.$request['roomCode']);
        }
        $roomType = $this->roomTypeRepository->findById($request['roomTypeId'])
            ?? throw new RuntimeException('Room type not found with id: '.$request['roomTypeId']);
        $branch = $this->branchRepository->findById($request['branchId'])
            ?? throw new RuntimeException('Branch not found with id: '.$request['branchId']);

        $room = new Room;
        $room->room_code = $request['roomCode'];
        $room->position = $request['position'];
        $room->note = $request['note'];
        $room->floor = $request['floor'];
        $room->room_type_id = $roomType->room_type_id;
        $room->setRelation('roomType', $roomType);
        $room->branch_id = $branch->branch_id;
        $room->setRelation('branch', $branch);
        $room->setRelation('specialty', null);

        if ($request['specialtyId'] !== null) {
            $this->assignSpecialty($room, $roomType, $request['specialtyId']);
        }

        return RoomResponse::toResponse($this->roomRepository->save($room));
    }

    public function updateRoom(int $id, array $request): array
    {
        $existing = $this->roomRepository->findById($id)
            ?? throw new RuntimeException('Room not found with id: '.$id);
        if ($this->roomRepository->existsByRoomCodeAndRoomIdNot($request['roomCode'], $id)) {
            throw new RuntimeException('Room code already exists: '.$request['roomCode']);
        }
        $roomType = $this->roomTypeRepository->findById($request['roomTypeId'])
            ?? throw new RuntimeException('Room type not found with id: '.$request['roomTypeId']);
        $branch = $this->branchRepository->findById($request['branchId'])
            ?? throw new RuntimeException('Branch not found with id: '.$request['branchId']);

        $existing->room_code = $request['roomCode'];
        $existing->position = $request['position'];
        $existing->note = $request['note'];
        $existing->floor = $request['floor'];
        $existing->room_type_id = $roomType->room_type_id;
        $existing->setRelation('roomType', $roomType);
        $existing->branch_id = $branch->branch_id;
        $existing->setRelation('branch', $branch);

        if ($request['specialtyId'] !== null) {
            $this->assignSpecialty($existing, $roomType, $request['specialtyId']);
        } else {
            $existing->specialty_id = null;
            $existing->setRelation('specialty', null);
        }

        return RoomResponse::toResponse($this->roomRepository->save($existing));
    }

    public function deleteRoom(int $id): void
    {
        $this->roomRepository->findById($id)
            ?? throw new RuntimeException('Room not found with id: '.$id);
        if ($this->bedRepository->existsByRoom_RoomId($id)) {
            throw new RuntimeException('Cannot delete room: There are beds currently in this room.');
        }
        $this->roomRepository->deleteById($id);
    }

    private function assignSpecialty(Room $room, RoomType $roomType, int $specialtyId): void
    {
        if (! $this->equalsIgnoreCase('Phòng khám', $roomType->room_type_name)) {
            throw new BusinessException("Chỉ loại phòng 'Phòng khám' mới được phép chọn chuyên khoa");
        }
        $specialty = $this->specialtyRepository->findById($specialtyId)
            ?? throw new BusinessException('Không tìm thấy chuyên khoa với id: '.$specialtyId);
        $room->specialty_id = $specialty->specialty_id;
        $room->setRelation('specialty', $specialty);
    }

    /** Java String.equalsIgnoreCase: same UTF-16 length, then per-character simple case folding. */
    private function equalsIgnoreCase(string $left, ?string $right): bool
    {
        if ($right === null) {
            return false;
        }
        if (strlen(mb_convert_encoding($left, 'UTF-16LE', 'UTF-8')) !== strlen(mb_convert_encoding($right, 'UTF-16LE', 'UTF-8'))) {
            return false;
        }
        $a = mb_str_split($left);
        $b = mb_str_split($right);
        if (count($a) !== count($b)) {
            return false;
        }
        foreach ($a as $i => $char) {
            $other = $b[$i];
            if ($char === $other) {
                continue;
            }
            $upper = mb_convert_case($char, MB_CASE_UPPER_SIMPLE);
            $otherUpper = mb_convert_case($other, MB_CASE_UPPER_SIMPLE);
            if ($upper !== $otherUpper
                && mb_convert_case($upper, MB_CASE_LOWER_SIMPLE) !== mb_convert_case($otherUpper, MB_CASE_LOWER_SIMPLE)) {
                return false;
            }
        }

        return true;
    }
}
