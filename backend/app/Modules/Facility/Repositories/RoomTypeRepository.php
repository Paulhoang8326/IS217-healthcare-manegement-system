<?php

namespace App\Modules\Facility\Repositories;

use App\Models\RoomType;
use Illuminate\Database\Eloquent\Collection;

class RoomTypeRepository
{
    /** @return Collection<int, RoomType> */
    public function findAll(): Collection
    {
        return RoomType::all();
    }

    public function findById(int $id): ?RoomType
    {
        return RoomType::find($id);
    }

    public function existsByRoomTypeName(?string $roomTypeName): bool
    {
        return RoomType::where('room_type_name', $roomTypeName)->exists();
    }

    public function existsByRoomTypeNameAndRoomTypeIdNot(?string $roomTypeName, int $roomTypeId): bool
    {
        return RoomType::where('room_type_name', $roomTypeName)->where('room_type_id', '<>', $roomTypeId)->exists();
    }

    public function save(RoomType $roomType): RoomType
    {
        $roomType->save();

        return $roomType;
    }

    public function deleteById(int $id): void
    {
        RoomType::find($id)?->delete();
    }
}
