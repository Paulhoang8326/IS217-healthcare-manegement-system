<?php

namespace App\Modules\Catalog\Repositories;

use App\Models\ConsultationFee;
use Illuminate\Database\Eloquent\Collection;

class ConsultationFeeRepository
{
    /** @return Collection<int, ConsultationFee> */
    public function findAllByOrderBySpecialtyAscFeeNameAsc(): Collection
    {
        return ConsultationFee::with('specialtyRef')
            ->orderBy('specialty', 'asc')
            ->orderBy('fee_name', 'asc')
            ->get();
    }

    public function findById(int $feeId): ?ConsultationFee
    {
        return ConsultationFee::with('specialtyRef')->find($feeId);
    }

    public function existsByFeeCodeIgnoreCase(string $feeCode): bool
    {
        return ConsultationFee::whereRaw('UPPER(fee_code) = UPPER(?)', [$feeCode])->exists();
    }

    public function existsByFeeCodeIgnoreCaseAndFeeIdNot(string $feeCode, int $feeId): bool
    {
        return ConsultationFee::whereRaw('UPPER(fee_code) = UPPER(?)', [$feeCode])
            ->where('fee_id', '<>', $feeId)
            ->exists();
    }

    public function save(ConsultationFee $consultationFee): ConsultationFee
    {
        $consultationFee->save();

        return $consultationFee;
    }
}
