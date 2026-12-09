<?php

namespace App\Modules\Facility\Repositories;

use App\Models\Bed;
use Illuminate\Database\Eloquent\Collection;

class BedRepository
{
    /** @return Collection<int, Bed> */
    public function findByRoom_RoomId(int $roomId): Collection
    {
        return Bed::where('room_id', $roomId)->get();
    }

    public function existsByRoom_RoomId(int $roomId): bool
    {
        return Bed::where('room_id', $roomId)->exists();
    }

    public function findById(int $id): ?Bed
    {
        return Bed::find($id);
    }

    public function save(Bed $bed): Bed
    {
        $bed->save();

        return $bed;
    }

    public function deleteById(int $id): void
    {
        Bed::find($id)?->delete();
    }
}
