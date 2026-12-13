<?php

namespace App\Modules\Payment\Resources;

use App\Models\PaymentRecord;
use App\Models\PaymentTransaction;
use App\Shared\Support\JavaDate;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Collection;

class PaymentRecordMapper
{
    /** @param Collection<int, PaymentTransaction>|null $transactions */
    public function toResponse(PaymentRecord $paymentRecord, ?Collection $transactions): array
    {
        return [
            'paymentRecordId' => $paymentRecord->payment_record_id,
            'appointmentId' => $paymentRecord->appointment?->appointment_id,
            'appointmentCode' => $paymentRecord->appointment?->appointment_code,
            'medicalRecordId' => $paymentRecord->medicalRecord?->med_record_id,
            'prescriptionId' => $paymentRecord->prescription?->prescription_id,
            'requestCode' => $paymentRecord->request_code,
            'totalPrice' => $this->number($paymentRecord->getAttribute('total_price')),
            'receivedAmount' => $this->number($paymentRecord->getAttribute('received_amount')),
            'paymentStatus' => $paymentRecord->getAttribute('payment_status')?->value,
            'createdAt' => $this->dateTime($paymentRecord->getAttribute('created_at')),
            'updatedAt' => $this->dateTime($paymentRecord->getAttribute('updated_at')),
            'paidAt' => $this->dateTime($paymentRecord->getAttribute('paid_at')),
            'transactions' => $transactions === null ? [] : $transactions->map($this->toTransactionResponse(...))->all(),
        ];
    }

    private function toTransactionResponse(PaymentTransaction $transaction): array
    {
        return [
            'transactionId' => $transaction->transaction_id,
            'transferType' => $transaction->transfer_type,
            'gateway' => $transaction->gateway,
            'accountNumber' => $transaction->account_number,
            'sepayTransactionId' => $transaction->sepay_transaction_id,
            'transferAmount' => $this->number($transaction->getAttribute('transfer_amount')),
            'transactionDate' => $this->dateTime($transaction->getAttribute('transaction_date')),
            'referenceCode' => $transaction->reference_code,
            'content' => $transaction->content,
            'description' => $transaction->description,
            'receiptNumber' => $transaction->receipt_number,
            'confirmedByAccountId' => $transaction->confirmedBy?->account_id,
            'confirmedByEmail' => $transaction->confirmedBy?->email,
            'processStatus' => $transaction->getAttribute('process_status')?->value,
        ];
    }

    private function number(mixed $value): ?float
    {
        return $value === null ? null : (float) $value;
    }

    private function dateTime(?DateTimeInterface $value): ?string
    {
        $dateTime = JavaDate::localDateTime($value);
        $fraction = $value === null ? '' : rtrim($value->format('u'), '0');

        // QUIRK-NEW: The pinned Java PaymentRecordMapper retains fractional seconds (mapper lines 25-27, 57).
        return $fraction === '' ? $dateTime : $dateTime.'.'.$fraction;
    }
}
