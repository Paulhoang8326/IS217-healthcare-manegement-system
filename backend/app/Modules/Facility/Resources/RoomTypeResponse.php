<?php

namespace App\Modules\Facility\Resources;

use App\Models\RoomType;

final class RoomTypeResponse
{
    public static function toResponse(RoomType $roomType): array
    {
        return [
            'roomTypeId' => $roomType->room_type_id,
            'roomTypeName' => $roomType->room_type_name,
        ];
    }
}
