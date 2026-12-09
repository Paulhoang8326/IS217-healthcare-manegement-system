<?php

namespace App\Modules\Facility\Repositories;

use App\Models\Room;
use Illuminate\Database\Eloquent\Collection;

class RoomRepository
{
    private const RELATIONS = ['roomType', 'branch', 'specialty'];

    /** @return Collection<int, Room> */
    public function findAll(): Collection
    {
        return Room::with(self::RELATIONS)->get();
    }

    /** @return Collection<int, Room> */
    public function findByRoomType_RoomTypeId(int $roomTypeId): Collection
    {
        return Room::with(self::RELATIONS)->where('room_type_id', $roomTypeId)->get();
    }

    public function findById(int $id): ?Room
    {
        return Room::with(self::RELATIONS)->find($id);
    }

    public function existsByRoomCode(?string $roomCode): bool
    {
        return Room::where('room_code', $roomCode)->exists();
    }

    public function existsByRoomCodeAndRoomIdNot(?string $roomCode, int $roomId): bool
    {
        return Room::where('room_code', $roomCode)->where('room_id', '<>', $roomId)->exists();
    }

    public function existsByRoomType_RoomTypeId(int $roomTypeId): bool
    {
        return Room::where('room_type_id', $roomTypeId)->exists();
    }

    public function save(Room $room): Room
    {
        $room->save();

        return $room;
    }

    public function deleteById(int $id): void
    {
        Room::find($id)?->delete();
    }
}
