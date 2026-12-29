<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $generalSurgery = DB::table('specialty')
            ->select('specialty_id')
            ->where('specialty_code', 'SUR')
            ->orWhereRaw('LOWER(TRIM(specialty_name)) = ?', ['ngoại tổng quát']);

        DB::table('consultation_fee')
            ->whereIn('specialty_id', $generalSurgery)
            ->where('is_active', 1)
            ->where('price', '<>', 15000)
            ->update(['price' => 15000, 'updated_at' => now()]);
    }

    public function down(): void
    {
        // Previous prices were set by administrators and cannot be inferred safely.
    }
};
