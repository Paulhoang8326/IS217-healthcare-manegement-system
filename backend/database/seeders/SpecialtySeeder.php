<?php

namespace Database\Seeders;

use App\Models\Specialty;
use Illuminate\Database\Seeder;

class SpecialtySeeder extends Seeder
{
    /**
     * Sample specialties for a fresh deployment. Keyed on the unique
     * specialty_code, so running it again leaves existing rows untouched.
     */
    public function run(): void
    {
        $rows = [
            ['NOI', 'Nội tổng quát'],
            ['NHI', 'Nhi khoa'],
            ['SAN', 'Sản phụ khoa'],
            ['TIM', 'Tim mạch'],
            ['TMH', 'Tai mũi họng'],
            ['MAT', 'Mắt'],
            ['DALIEU', 'Da liễu'],
            ['RHM', 'Răng hàm mặt'],
            ['SUR', 'Ngoại tổng quát'],
        ];

        foreach ($rows as [$code, $name]) {
            Specialty::firstOrCreate(['specialty_code' => $code], ['specialty_name' => $name]);
        }
    }
}
