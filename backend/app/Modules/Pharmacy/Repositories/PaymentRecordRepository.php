<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\PaymentRecord;

class PaymentRecordRepository
{
    public function findByPrescription_PrescriptionId(int $prescriptionId): ?PaymentRecord
    {
        return PaymentRecord::where('prescription_id', $prescriptionId)->first();
    }

    public function save(PaymentRecord $paymentRecord): PaymentRecord
    {
        $paymentRecord->save();

        return $paymentRecord;
    }
}
