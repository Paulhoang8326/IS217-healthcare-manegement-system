<?php

namespace App\Modules\Report\Repositories;

use App\Enums\PaymentTransactionStatus;
use App\Models\PaymentTransaction;
use Illuminate\Database\Eloquent\Collection;

class PaymentTransactionRepository
{
    /** @return Collection<int, PaymentTransaction> */
    public function findSuccessfulRevenueTransactions(
        PaymentTransactionStatus $status,
        string $fromDateTime,
        string $toDateTime,
        ?string $gateway,
    ): Collection {
        $query = PaymentTransaction::query()
            ->whereHas('paymentRecord')
            ->with(['paymentRecord.appointment', 'paymentRecord.medicalRecord', 'paymentRecord.prescription'])
            ->where('process_status', $status->value)
            ->where('transaction_date', '>=', $fromDateTime)
            ->where('transaction_date', '<', $toDateTime)
            ->orderBy('transaction_date');

        if ($gateway !== null) {
            // Keep the uppercased comparison sensitive to trailing spaces and accents.
            $query->whereRaw('CAST(UPPER(gateway) AS BINARY) = CAST(UPPER(?) AS BINARY)', [$gateway]);
        }

        return $query->get();
    }
}
