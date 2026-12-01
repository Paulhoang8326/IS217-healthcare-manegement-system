<?php

namespace App\Modules\MedicalRecord\Services;

use App\Enums\PaymentStatus;
use App\Models\MedicalRecord;
use App\Models\PaymentRecord;
use App\Modules\MedicalRecord\Repositories\LabTestRequestRepository;
use App\Modules\MedicalRecord\Repositories\MedicalRecordRepository;
use App\Modules\MedicalRecord\Repositories\MedicalServiceRequestRepository;
use App\Modules\MedicalRecord\Repositories\PaymentRecordRepository;
use App\Shared\Exceptions\ResourceNotFoundException;
use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;

class MedicalRecordBillingService
{
    public function __construct(
        private MedicalRecordRepository $medicalRecordRepository,
        private LabTestRequestRepository $labTestRequestRepository,
        private MedicalServiceRequestRepository $medicalServiceRequestRepository,
        private PaymentRecordRepository $paymentRecordRepository,
    ) {}

    public function initializePaymentRecord(?MedicalRecord $medicalRecord): void
    {
        DB::transaction(function () use ($medicalRecord): void {
            if ($medicalRecord === null || $medicalRecord->getKey() === null) {
                return;
            }

            $medicalRecordId = (int) $medicalRecord->getKey();
            if ($this->paymentRecordRepository->findByMedicalRecord_MedicalRecordId($medicalRecordId) !== null) {
                return;
            }

            $paymentRecord = new PaymentRecord;
            $paymentRecord->setAttribute('med_record_id', $medicalRecordId);
            $paymentRecord->setAttribute('request_code', $this->buildRequestCode($medicalRecordId));
            $paymentRecord->setAttribute('total_price', (string) $this->defaultAmount($medicalRecord->getAttribute('total_price')));
            $paymentRecord->setAttribute('received_amount', (string) BigDecimal::zero());
            $paymentRecord->setAttribute('payment_status', PaymentStatus::UNPAID);
            $this->paymentRecordRepository->save($paymentRecord);
        });
    }

    public function syncBilling(int $medicalRecordId): void
    {
        DB::transaction(function () use ($medicalRecordId): void {
            $medicalRecord = $this->medicalRecordRepository->findByIdForUpdate($medicalRecordId);
            if ($medicalRecord === null) {
                throw new ResourceNotFoundException('Medical record not found with id: '.$medicalRecordId);
            }

            $totalPrice = $this->sumActiveLabTestRequests($medicalRecordId)
                ->plus($this->sumActiveMedicalServiceRequests($medicalRecordId));

            if ($this->hasAmountChanged($medicalRecord->getRawOriginal('total_price'), $totalPrice)) {
                $medicalRecord->setAttribute('total_price', (string) $totalPrice);
            }
            $this->medicalRecordRepository->save($medicalRecord);

            $paymentRecord = $this->paymentRecordRepository->findByMedicalRecordIdForUpdate($medicalRecordId);
            if ($paymentRecord === null) {
                $paymentRecord = new PaymentRecord;
                $paymentRecord->setAttribute('med_record_id', $medicalRecordId);
                $paymentRecord->setAttribute('request_code', $this->buildRequestCode($medicalRecordId));
                $paymentRecord->setAttribute('received_amount', (string) BigDecimal::zero());
            }

            if (! $paymentRecord->exists || $this->hasAmountChanged($paymentRecord->getRawOriginal('total_price'), $totalPrice)) {
                $paymentRecord->setAttribute('total_price', (string) $totalPrice);
            }

            $paymentStatus = $this->resolvePaymentStatus($totalPrice, $paymentRecord->getAttribute('received_amount'));
            if (! $paymentRecord->exists || $paymentRecord->getRawOriginal('payment_status') !== $paymentStatus->value) {
                $paymentRecord->setAttribute('payment_status', $paymentStatus);
            }

            $this->paymentRecordRepository->save($paymentRecord);
        });
    }

    private function sumActiveLabTestRequests(int $medicalRecordId): BigDecimal
    {
        // QUIRK-NEW: Java calls this sumActive*, but the repository JPQL sums all rows for the medical record without filtering status.
        return $this->defaultAmount($this->labTestRequestRepository->sumTotalPriceByMedicalRecordId($medicalRecordId));
    }

    private function sumActiveMedicalServiceRequests(int $medicalRecordId): BigDecimal
    {
        // QUIRK-NEW: Java calls this sumActive*, but the repository JPQL sums all rows for the medical record without filtering status.
        return $this->defaultAmount($this->medicalServiceRequestRepository->sumTotalPriceByMedicalRecordId($medicalRecordId));
    }

    private function resolvePaymentStatus(BigDecimal $totalPrice, mixed $receivedAmount): PaymentStatus
    {
        $expected = $totalPrice;
        $received = $this->defaultAmount($receivedAmount);

        // QUIRK-NEW: Java returns UNPAID when expected total is 0 even if receivedAmount > 0, and never clears paidAt.
        if ($expected->compareTo(BigDecimal::zero()) === 0 || $received->compareTo(BigDecimal::zero()) === 0) {
            return PaymentStatus::UNPAID;
        }

        return $received->compareTo($expected) < 0 ? PaymentStatus::PARTIAL : PaymentStatus::PAID;
    }

    private function defaultAmount(mixed $amount): BigDecimal
    {
        if ($amount === null || $amount === '') {
            return BigDecimal::zero();
        }

        return BigDecimal::of((string) $amount);
    }

    private function hasAmountChanged(mixed $currentAmount, BigDecimal $newAmount): bool
    {
        if ($currentAmount === null || $currentAmount === '') {
            return true;
        }

        return BigDecimal::of((string) $currentAmount)->compareTo($newAmount) !== 0;
    }

    private function buildRequestCode(int $medicalRecordId): string
    {
        return 'MR-'.$medicalRecordId;
    }
}
