<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\Specialty;
use Illuminate\Database\Seeder;

class RoomSeeder extends Seeder
{
    /**
     * One examination room per specialty in each branch from BranchSeeder, so
     * doctor schedules have a room to use. Keyed on the unique room_code.
     */
    public function run(): void
    {
        $branchPrefixes = [
            'Chi nhánh Thủ Đức' => 'TD',
            'Chi nhánh Quận 1' => 'Q1',
            'Chi nhánh Bình Thạnh' => 'BT',
        ];

        $roomType = RoomType::firstOrCreate(['room_type_name' => 'Phòng khám']);
        $specialties = Specialty::where('is_active', 1)->orderBy('specialty_id')->get();

        foreach ($branchPrefixes as $branchName => $prefix) {
            $branch = Branch::where('branch_name', $branchName)->first();
            if ($branch === null) {
                continue;
            }

            foreach ($specialties as $index => $specialty) {
                $floor = intdiv($index, 4) + 1;
                $number = $floor * 100 + $index % 4 + 1;

                Room::firstOrCreate(['room_code' => $prefix.'-'.$number], [
                    'room_type_id' => $roomType->room_type_id,
                    'branch_id' => $branch->branch_id,
                    'specialty_id' => $specialty->specialty_id,
                    'floor' => $floor,
                    'position' => 'Tầng '.$floor.', phòng '.$number,
                    'note' => 'Phòng khám '.$specialty->specialty_name,
                ]);
            }
        }
    }
}
