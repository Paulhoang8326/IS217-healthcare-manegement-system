<?php

namespace Database\Seeders;

use App\Models\Branch;
use Illuminate\Database\Seeder;

class BranchSeeder extends Seeder
{
    /**
     * Sample branches for a fresh deployment. Keyed on the unique branch_name,
     * so running it again leaves existing rows untouched.
     */
    public function run(): void
    {
        $rows = [
            ['Chi nhánh Thủ Đức', 'Khu phố 6, Phường Linh Trung, TP. Thủ Đức, TP. Hồ Chí Minh', '028 0000 0001'],
            ['Chi nhánh Quận 1', 'Đường Nguyễn Thị Minh Khai, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh', '028 0000 0002'],
            ['Chi nhánh Bình Thạnh', 'Đường Điện Biên Phủ, Phường 25, Quận Bình Thạnh, TP. Hồ Chí Minh', '028 0000 0003'],
        ];

        foreach ($rows as [$name, $address, $hotline]) {
            Branch::firstOrCreate(
                ['branch_name' => $name],
                ['branch_address' => $address, 'branch_hotline' => $hotline],
            );
        }
    }
}
