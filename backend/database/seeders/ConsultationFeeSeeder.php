<?php

namespace Database\Seeders;

use App\Models\ConsultationFee;
use App\Models\Specialty;
use Illuminate\Database\Seeder;

class ConsultationFeeSeeder extends Seeder
{
    /**
     * One consultation fee per specialty from SpecialtySeeder. Booking picks the
     * first active fee of the doctor's specialty. Keyed on the unique fee_code.
     */
    public function run(): void
    {
        $prices = [
            'NOI' => 150000,
            'NHI' => 150000,
            'SAN' => 200000,
            'TIM' => 250000,
            'TMH' => 150000,
            'MAT' => 150000,
            'DALIEU' => 150000,
            'RHM' => 200000,
            'SUR' => 15000,
        ];

        foreach ($prices as $code => $price) {
            $specialty = Specialty::where('specialty_code', $code)->first();
            if ($specialty === null) {
                continue;
            }

            ConsultationFee::firstOrCreate(['fee_code' => 'KB-'.$code], [
                'fee_name' => 'Khám '.$specialty->specialty_name,
                'specialty' => $specialty->specialty_name,
                'specialty_id' => $specialty->specialty_id,
                'price' => $price,
            ]);
        }
    }
}
