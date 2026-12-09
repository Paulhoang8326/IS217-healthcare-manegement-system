<?php

namespace App\Modules\MedicalRecord\Repositories;

use App\Models\MedicalServiceRequest;

class MedicalServiceRequestRepository
{
    public function sumTotalPriceByMedicalRecordId(int $medicalRecordId): string
    {
        $total = MedicalServiceRequest::query()
            ->where('med_record_id', $medicalRecordId)
            ->selectRaw('COALESCE(SUM(total_price), 0) as total_price')
            ->value('total_price');

        return $total === null ? '0' : (string) $total;
    }
}
