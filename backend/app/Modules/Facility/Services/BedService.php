<?php

namespace App\Modules\Facility\Services;

use App\Enums\BedStatus;
use App\Models\Bed;
use App\Modules\Facility\Repositories\BedRepository;
use App\Modules\Facility\Repositories\RoomRepository;
use App\Modules\Facility\Resources\BedResponse;
use InvalidArgumentException;
use RuntimeException;

class BedService
{
    public function __construct(
        private BedRepository $bedRepository,
        private RoomRepository $roomRepository,
    ) {}

    public function getBedsByRoom(int $roomId): array
    {
        $this->roomRepository->findById($roomId)
            ?? throw new RuntimeException('Room not found with id: '.$roomId);

        return $this->bedRepository->findByRoom_RoomId($roomId)
            ->map(fn (Bed $bed) => BedResponse::toResponse($bed))
            ->values()->all();
    }

    public function addBed(int $roomId, array $request): array
    {
        $room = $this->roomRepository->findById($roomId)
            ?? throw new RuntimeException('Room not found with id: '.$roomId);

        $bed = new Bed;
        $bed->price = $request['price'];
        // QUIRK-NEW [QN-21]: status from the request body is ignored; a new bed is always AVAILABLE.
        $bed->setAttribute('status', BedStatus::AVAILABLE);
        $bed->room_id = $room->room_id;

        return BedResponse::toResponse($this->bedRepository->save($bed));
    }

    public function updateBed(int $bedId, array $request): array
    {
        $existing = $this->bedRepository->findById($bedId)
            ?? throw new RuntimeException('Bed not found with id: '.$bedId);
        $existing->price = $request['price'];
        $status = $request['status'];
        if ($status !== null && trim($status, "\x00..\x20") !== '') {
            $existing->setAttribute('status', $this->valueOf(mb_strtoupper($status, 'UTF-8')));
        }

        return BedResponse::toResponse($this->bedRepository->save($existing));
    }

    public function deleteBed(int $bedId): void
    {
        $this->bedRepository->findById($bedId)
            ?? throw new RuntimeException('Bed not found with id: '.$bedId);
        $this->bedRepository->deleteById($bedId);
    }

    /** Bed.BedStatus.valueOf: exact constant name, no trimming. */
    private function valueOf(string $name): BedStatus
    {
        // QUIRK-NEW [QN-21]: an unknown status is IllegalArgumentException from Enum.valueOf, so it returns 500 instead of 400.
        return BedStatus::tryFrom($name)
            ?? throw new InvalidArgumentException('No enum constant com.healthcare.backend.entity.Bed.BedStatus.'.$name);
    }
}
