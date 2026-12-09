<?php

namespace App\Modules\Facility\Resources;

use App\Models\Room;

final class RoomResponse
{
    public static function toResponse(Room $room): array
    {
        $specialty = $room->specialty;

        return [
            'roomId' => $room->room_id,
            'roomCode' => $room->room_code,
            'position' => $room->position,
            'note' => $room->note,
            'floor' => $room->floor,
            'roomTypeId' => $room->roomType->room_type_id,
            'roomTypeName' => $room->roomType->room_type_name,
            'branchId' => $room->branch->branch_id,
            'branchName' => $room->branch->branch_name,
            'specialtyId' => $specialty?->specialty_id,
            'specialtyName' => $specialty?->specialty_name,
        ];
    }
}
