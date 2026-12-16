<?php

namespace App\Modules\Appointment\Repositories;

use App\Models\PaymentTransaction;

class PaymentTransactionRepository
{
    public function findBySepayTransactionId(string $id): ?PaymentTransaction
    {
        return PaymentTransaction::where('sepay_transaction_id', $id)->first();
    }

    public function save(PaymentTransaction $transaction): PaymentTransaction
    {
        $transaction->save();

        return $transaction;
    }

    public function saveIncomingIfAbsent(PaymentTransaction $transaction): PaymentTransaction
    {
        // firstOrCreate also handles a concurrent insert using the existing unique ID.
        return PaymentTransaction::firstOrCreate(
            ['sepay_transaction_id' => $transaction->sepay_transaction_id], $transaction->getAttributes(),
        );
    }
}
