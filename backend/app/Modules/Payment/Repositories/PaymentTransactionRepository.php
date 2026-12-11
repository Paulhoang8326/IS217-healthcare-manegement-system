<?php

namespace App\Modules\Payment\Repositories;

use App\Models\PaymentTransaction;
use Illuminate\Database\Eloquent\Collection;

class PaymentTransactionRepository
{
    public function findBySepayTransactionId(string $sepayTransactionId): ?PaymentTransaction
    {
        return PaymentTransaction::where('sepay_transaction_id', $sepayTransactionId)->first();
    }

    public function save(PaymentTransaction $transaction): PaymentTransaction
    {
        $transaction->save();

        return $transaction;
    }

    /** @return Collection<int, PaymentTransaction> */
    public function findByPaymentRecord_PaymentRecordIdOrderByTransactionDateDesc(int $paymentRecordId): Collection
    {
        return PaymentTransaction::with('confirmedBy')
            ->where('payment_record_id', $paymentRecordId)
            ->orderByDesc('transaction_date')
            ->get();
    }
}
