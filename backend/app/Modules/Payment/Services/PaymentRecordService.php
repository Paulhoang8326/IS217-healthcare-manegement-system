<?php

namespace App\Modules\Payment\Services;

use App\Enums\MedicalRecordStatus;
use App\Enums\PaymentStatus;
use App\Enums\PaymentTransactionStatus;
use App\Models\Account;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\PaymentTransaction;
use App\Modules\MedicalRecord\Services\MedicalRecordBillingService;
use App\Modules\Payment\Repositories\AccountRepository;
use App\Modules\Payment\Repositories\LabTestRequestRepository;
use App\Modules\Payment\Repositories\MedicalRecordRepository;
use App\Modules\Payment\Repositories\MedicalServiceRequestRepository;
use App\Modules\Payment\Repositories\PatientRepository;
use App\Modules\Payment\Repositories\PaymentRecordRepository;
use App\Modules\Payment\Repositories\PaymentTransactionRepository;
use App\Modules\Payment\Resources\PaymentRecordMapper;
use App\Shared\Auth\CurrentUser;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DataIntegrityViolationException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\Sepay;
use Brick\Math\BigDecimal;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

class PaymentRecordService
{
    public function __construct(
        private PaymentRecordRepository $paymentRecordRepository,
        private PaymentTransactionRepository $paymentTransactionRepository,
        private PatientRepository $patientRepository,
        private PaymentRecordMapper $paymentRecordMapper,
        private MedicalRecordRepository $medicalRecordRepository,
        private AccountRepository $accountRepository,
        private MedicalRecordBillingService $medicalRecordBillingService,
        private LabTestRequestRepository $labTestRequestRepository,
        private MedicalServiceRequestRepository $medicalServiceRequestRepository,
    ) {}

    public function getAll(?PaymentStatus $paymentStatus, ?int $appointmentId, ?int $medicalRecordId, bool $includeAppointmentStatus = false): array
    {
        return $this->paymentRecordRepository->findAllByFilters($paymentStatus, $appointmentId, $medicalRecordId)
            ->filter(function (PaymentRecord $paymentRecord): bool {
                if ($this->isCurrentUserPatient()) {
                    // QUIRK-NEW: Resolve the profile inside the filter; empty results need no profile (Java PaymentRecordServiceImpl:69-70).
                    $currentPatientId = $this->findCurrentPatientOrThrow()->patient_id;
                    if ($paymentRecord->medicalRecord?->patient !== null) {
                        return $paymentRecord->medicalRecord->patient->patient_id === $currentPatientId;
                    }
                    if ($paymentRecord->appointment?->patient !== null) {
                        return $paymentRecord->appointment->patient->patient_id === $currentPatientId;
                    }
                    if ($paymentRecord->prescription?->medicalRecord?->patient !== null) {
                        return $paymentRecord->prescription->medicalRecord->patient->patient_id === $currentPatientId;
                    }

                    return false;
                }

                return true;
            })
            ->sortByDesc(fn (PaymentRecord $paymentRecord) => $paymentRecord->getAttribute('created_at'))
            ->map(function (PaymentRecord $paymentRecord) use ($includeAppointmentStatus): array {
                $row = $this->toResponseWithTransactions($paymentRecord);
                if ($includeAppointmentStatus) {
                    $row['appointmentStatus'] = $paymentRecord->appointment?->getAttribute('status')?->value;
                }

                return $row;
            })
            ->values()
            ->all();
    }

    public function getById(int $paymentRecordId): array
    {
        $paymentRecord = $this->paymentRecordRepository->findById($paymentRecordId)
            ?? throw new ResourceNotFoundException('Payment record not found with id: '.$paymentRecordId);

        // QUIRK-01: ADMIN also enters the PATIENT ownership check.
        if ($this->isCurrentUserPatient()) {
            $currentPatientId = $this->findCurrentPatientOrThrow()->patient_id;
            $isOwner = false;
            if ($paymentRecord->medicalRecord?->patient !== null) {
                $isOwner = $paymentRecord->medicalRecord->patient->patient_id === $currentPatientId;
            } elseif ($paymentRecord->appointment?->patient !== null) {
                $isOwner = $paymentRecord->appointment->patient->patient_id === $currentPatientId;
            } elseif ($paymentRecord->prescription?->medicalRecord?->patient !== null) {
                $isOwner = $paymentRecord->prescription->medicalRecord->patient->patient_id === $currentPatientId;
            }
            if (! $isOwner) {
                throw new BusinessException('Patient is not allowed to access this payment record');
            }
        }

        return $this->toResponseWithTransactions($paymentRecord);
    }

    public function recordMedicalRecordCashPayment(int $medicalRecordId, array $request): array
    {
        return DB::transaction(function () use ($medicalRecordId, $request): array {
            $currentAccount = $this->findCurrentAccountOrThrow();
            $medicalRecord = $this->medicalRecordRepository->findByIdForUpdate($medicalRecordId)
                ?? throw new ResourceNotFoundException('Medical record not found with id: '.$medicalRecordId);

            if ($medicalRecord->getAttribute('status') !== MedicalRecordStatus::DRAFT) {
                throw new BusinessException('Only draft medical records can be paid and moved to IN_PROGRESS');
            }

            $this->medicalRecordBillingService->syncBilling($medicalRecordId);
            // Billing uses a separate Eloquent instance; keep its total and optimistic version current.
            $medicalRecord->refresh();

            $paymentRecord = $this->paymentRecordRepository->findByMedicalRecordIdForUpdate($medicalRecordId)
                ?? throw new ResourceNotFoundException('Medical record payment record not found for id: '.$medicalRecordId);

            $this->validateExactAmount($request['receivedAmount'] ?? null, $paymentRecord->getAttribute('total_price'));

            $paymentRecord->setAttribute('received_amount', $request['receivedAmount']);
            $paymentRecord->setAttribute('paid_at', now());
            $paymentRecord->setAttribute('payment_status', PaymentStatus::PAID);

            $transaction = (new PaymentTransaction)->setDateFormat('Y-m-d H:i:s.u')->fill([
                'payment_record_id' => $paymentRecord->payment_record_id,
                'gateway' => 'CASH',
                'transfer_type' => 'cash',
                'transfer_amount' => $request['receivedAmount'],
                'transaction_date' => $paymentRecord->getAttribute('paid_at'),
                'receipt_number' => $request['receiptNumber'] ?? null,
                'content' => $request['note'] ?? null,
                'description' => $request['note'] ?? null,
                'raw_data' => $request['note'] ?? null,
                'confirmed_by_account_id' => $currentAccount->account_id,
                'process_status' => PaymentTransactionStatus::SUCCESS,
            ]);

            $medicalRecord->setAttribute('status', MedicalRecordStatus::IN_PROGRESS);
            $this->paymentTransactionRepository->save($transaction);
            $this->paymentRecordRepository->save($paymentRecord);
            $this->medicalRecordRepository->save($medicalRecord);

            $this->propagateInternalRequestPayments($medicalRecordId);

            return $this->toResponseWithTransactions($paymentRecord);
        });
    }

    public function recordPrescriptionCashPayment(int $prescriptionId): array
    {
        return DB::transaction(function () use ($prescriptionId): array {
            $currentAccount = $this->findCurrentAccountOrThrow();
            $paymentRecord = $this->paymentRecordRepository->findByPrescriptionIdForUpdate($prescriptionId)
                ?? throw new ResourceNotFoundException('Prescription payment record not found for id: '.$prescriptionId);

            if ($paymentRecord->getAttribute('payment_status') === PaymentStatus::PAID) {
                return $this->toResponseWithTransactions($paymentRecord);
            }

            $paymentRecord->setAttribute('received_amount', $paymentRecord->getAttribute('total_price'));
            $paymentRecord->setAttribute('paid_at', now());
            $paymentRecord->setAttribute('payment_status', PaymentStatus::PAID);

            $transaction = (new PaymentTransaction)->setDateFormat('Y-m-d H:i:s.u')->fill([
                'payment_record_id' => $paymentRecord->payment_record_id,
                'gateway' => 'CASH',
                'transfer_type' => 'cash',
                'transfer_amount' => $paymentRecord->getAttribute('total_price'),
                'transaction_date' => $paymentRecord->getAttribute('paid_at'),
                'content' => 'Thanh toán tiền mặt đơn thuốc '.$paymentRecord->request_code,
                'description' => 'Thanh toán tiền mặt đơn thuốc '.$paymentRecord->request_code,
                'raw_data' => 'CASH PAYMENT',
                'confirmed_by_account_id' => $currentAccount->account_id,
                'process_status' => PaymentTransactionStatus::SUCCESS,
            ]);

            $this->paymentTransactionRepository->save($transaction);
            $this->paymentRecordRepository->save($paymentRecord);

            return $this->toResponseWithTransactions($paymentRecord);
        });
    }

    public function confirmMedicalRecordPaymentFromSepayWebhook(?array $request, ?string $secretKeyHeader, ?string $liveReference = null): array
    {
        return DB::transaction(function () use ($request, $secretKeyHeader, $liveReference): array {
            $this->validateSepaySecret($secretKeyHeader);
            $this->validateIncomingTransfer($request);

            if (config('sepay.mode') === 'live') {
                $liveReference ??= Sepay::liveReference($request);
                if (! str_starts_with($liveReference, 'MR-')) {
                    throw Sepay::reconciliationRequired($request, 'unexpected payment type');
                }
            }

            if (($request['id'] ?? null) !== null) {
                $existingTransaction = $this->paymentTransactionRepository->findBySepayTransactionId((string) $request['id']);
                if ($existingTransaction !== null) {
                    if ($liveReference !== null && $existingTransaction->paymentRecord->med_record_id !== $this->parsePaymentOwnerId(substr($liveReference, 3))) {
                        throw Sepay::reconciliationRequired($request, 'transaction belongs to another payment');
                    }

                    // Preserve Java's cross-owner duplicate-ID behavior before parsing the MR code.
                    return $this->toResponseWithTransactions($existingTransaction->paymentRecord);
                }
            }

            $code = $liveReference;
            foreach (['content', 'description', 'code'] as $field) {
                $value = $request[$field] ?? null;
                if ($code !== null || Sepay::isBlank($value)) {
                    continue;
                }
                $upper = mb_strtoupper($field === 'code' ? Sepay::trim($value) : $value);
                if (preg_match('/MR-[0-9]+/', $upper, $match)) {
                    $code = $match[0];
                } elseif ($field === 'code') {
                    if (str_starts_with($upper, 'MR-')) {
                        $code = $upper;
                    } elseif (preg_match('/^[0-9]+$/D', $upper)) {
                        $code = 'MR-'.$upper;
                    }
                }
            }
            if ($code === null || ! str_starts_with($code, 'MR-')) {
                throw new BusinessException('Medical Record code was not found in SePay webhook payload');
            }

            $medicalRecordId = $this->parsePaymentOwnerId(substr($code, 3));
            // Locking reads hydrate current Eloquent rows, matching Java's refresh under the locks.
            $medicalRecord = $this->medicalRecordRepository->findByIdForUpdate($medicalRecordId)
                ?? throw ($liveReference === null
                    ? new ResourceNotFoundException('Medical record not found with id: '.$medicalRecordId)
                    : Sepay::reconciliationRequired($request, 'medical record not found'));
            $paymentRecord = $this->paymentRecordRepository->findByMedicalRecordIdForUpdate($medicalRecordId)
                ?? throw ($liveReference === null
                    ? new ResourceNotFoundException('Medical record payment record not found for id: '.$medicalRecordId)
                    : Sepay::reconciliationRequired($request, 'medical record invoice not found'));

            if ($paymentRecord->getAttribute('payment_status') === PaymentStatus::PAID) {
                if ($liveReference !== null && ! $this->isRecordedLiveTransfer($paymentRecord, $request['id'])) {
                    throw Sepay::reconciliationRequired($request, 'payment is already settled');
                }

                return $this->toResponseWithTransactions($paymentRecord);
            }
            if ($medicalRecord->getAttribute('status') !== MedicalRecordStatus::DRAFT) {
                throw new BusinessException('Only draft medical records can be paid and moved to IN_PROGRESS');
            }

            $transferAmount = BigDecimal::of((string) ($request['transferAmount'] ?? 0));
            if (BigDecimal::of($paymentRecord->getAttribute('total_price'))->compareTo($transferAmount) !== 0) {
                throw new BusinessException('Transfer amount does not match expected medical record total price: '.BigDecimal::of($paymentRecord->getAttribute('total_price'))->strippedOfTrailingZeros());
            }

            $paymentRecord->setAttribute('received_amount', (string) $transferAmount);
            $paymentRecord->setAttribute('paid_at', now());
            $paymentRecord->setAttribute('payment_status', PaymentStatus::PAID);
            $transaction = (new PaymentTransaction)->setDateFormat('Y-m-d H:i:s.u')->fill([
                'payment_record_id' => $paymentRecord->payment_record_id,
                'sepay_transaction_id' => ($request['id'] ?? null) === null ? null : (string) $request['id'],
                'gateway' => Sepay::isBlank($request['gateway'] ?? null) ? 'SEPAY' : $request['gateway'],
                'transfer_type' => $request['transferType'] ?? null,
                'transfer_amount' => (string) $transferAmount,
                'transaction_date' => $paymentRecord->getAttribute('paid_at'),
                'reference_code' => $request['referenceCode'] ?? null,
                'account_number' => Sepay::receivingAccount($request),
                'content' => $request['content'] ?? null,
                'description' => $request['description'] ?? null,
                'raw_data' => $request['content'] ?? null,
                'process_status' => PaymentTransactionStatus::SUCCESS,
            ]);
            $medicalRecord->setAttribute('status', MedicalRecordStatus::IN_PROGRESS);

            try {
                $this->paymentTransactionRepository->save($transaction);
                $this->paymentRecordRepository->save($paymentRecord);
                $this->medicalRecordRepository->saveAndFlush($medicalRecord);
                $medicalRecord->refresh();
                $this->propagateInternalRequestPayments($medicalRecordId);

                return $this->toResponseWithTransactions($paymentRecord);
            } catch (DataIntegrityViolationException $exception) {
                throw new BusinessException('Payment confirmation conflict detected', previous: $exception);
            } catch (QueryException $exception) {
                // QUIRK-NEW: Java's Oracle ORA-12899 escapes the integrity catch as runtime 500 (baseline lines 306-316).
                if ((int) ($exception->errorInfo[1] ?? 0) === 1406) {
                    throw new RuntimeException((string) ($exception->errorInfo[2] ?? $exception->getMessage()), previous: $exception);
                }
                if ($this->isConstraintViolation($exception)) {
                    throw new BusinessException('Payment confirmation conflict detected', previous: $exception);
                }
                throw $exception;
            }
        });
    }

    public function confirmPrescriptionPaymentFromSepayWebhook(?array $request, ?string $secretKeyHeader, ?string $liveReference = null): array
    {
        return DB::transaction(function () use ($request, $secretKeyHeader, $liveReference): array {
            $this->validateSepaySecret($secretKeyHeader);
            $this->validateIncomingTransfer($request);

            if (config('sepay.mode') === 'live') {
                $liveReference ??= Sepay::liveReference($request);
                if (! str_starts_with($liveReference, 'PR-')) {
                    throw Sepay::reconciliationRequired($request, 'unexpected payment type');
                }
            }

            if (($request['id'] ?? null) !== null) {
                $existingTransaction = $this->paymentTransactionRepository->findBySepayTransactionId((string) $request['id']);
                if ($existingTransaction !== null) {
                    if ($liveReference !== null && $existingTransaction->paymentRecord->prescription_id !== $this->parsePaymentOwnerId(substr($liveReference, 3))) {
                        throw Sepay::reconciliationRequired($request, 'transaction belongs to another payment');
                    }

                    // Preserve Java's cross-owner duplicate-ID behavior before parsing the PR code.
                    return $this->toResponseWithTransactions($existingTransaction->paymentRecord);
                }
            }

            $code = $liveReference;
            foreach (['content', 'description', 'code'] as $field) {
                $value = $request[$field] ?? null;
                if ($code !== null || Sepay::isBlank($value)) {
                    continue;
                }
                $upper = mb_strtoupper($field === 'code' ? Sepay::trim($value) : $value);
                if (preg_match('/PR-[0-9]+/', $upper, $match)) {
                    $code = $match[0];
                } elseif ($field === 'code') {
                    if (str_starts_with($upper, 'PR-')) {
                        $code = $upper;
                    } elseif (preg_match('/^[0-9]+$/D', $upper)) {
                        $code = 'PR-'.$upper;
                    }
                }
            }
            if ($code === null || ! str_starts_with($code, 'PR-')) {
                throw new BusinessException('Prescription code was not found in SePay webhook payload');
            }

            $prescriptionId = $this->parsePaymentOwnerId(substr($code, 3));
            $paymentRecord = $this->paymentRecordRepository->findByPrescriptionIdForUpdate($prescriptionId)
                ?? throw ($liveReference === null
                    ? new ResourceNotFoundException('Prescription payment record not found for id: '.$prescriptionId)
                    : Sepay::reconciliationRequired($request, 'prescription invoice not found'));

            if ($paymentRecord->getAttribute('payment_status') === PaymentStatus::PAID) {
                if ($liveReference !== null && ! $this->isRecordedLiveTransfer($paymentRecord, $request['id'])) {
                    throw Sepay::reconciliationRequired($request, 'payment is already settled');
                }

                return $this->toResponseWithTransactions($paymentRecord);
            }

            $transferAmount = BigDecimal::of((string) ($request['transferAmount'] ?? 0));
            if (BigDecimal::of($paymentRecord->getAttribute('total_price'))->compareTo($transferAmount) !== 0) {
                throw new BusinessException('Transfer amount does not match expected prescription total price: '.BigDecimal::of($paymentRecord->getAttribute('total_price'))->strippedOfTrailingZeros());
            }

            $paymentRecord->setAttribute('received_amount', (string) $transferAmount);
            $paymentRecord->setAttribute('paid_at', now());
            $paymentRecord->setAttribute('payment_status', PaymentStatus::PAID);

            $transaction = (new PaymentTransaction)->setDateFormat('Y-m-d H:i:s.u')->fill([
                'payment_record_id' => $paymentRecord->payment_record_id,
                'sepay_transaction_id' => ($request['id'] ?? null) === null ? null : (string) $request['id'],
                'gateway' => Sepay::isBlank($request['gateway'] ?? null) ? 'SEPAY' : $request['gateway'],
                'transfer_type' => $request['transferType'] ?? null,
                'transfer_amount' => (string) $transferAmount,
                'transaction_date' => $paymentRecord->getAttribute('paid_at'),
                'reference_code' => $request['referenceCode'] ?? null,
                'account_number' => Sepay::receivingAccount($request),
                'content' => $request['content'] ?? null,
                'description' => $request['description'] ?? null,
                'raw_data' => $request['content'] ?? null,
                'process_status' => PaymentTransactionStatus::SUCCESS,
            ]);

            try {
                $this->paymentTransactionRepository->save($transaction);
                $this->paymentRecordRepository->save($paymentRecord);

                return $this->toResponseWithTransactions($paymentRecord);
            } catch (DataIntegrityViolationException $exception) {
                throw new BusinessException('Payment confirmation conflict detected', previous: $exception);
            } catch (QueryException $exception) {
                // QUIRK-NEW: Java's Oracle ORA-12899 escapes the integrity catch as runtime 500 (baseline lines 464-469).
                if ((int) ($exception->errorInfo[1] ?? 0) === 1406) {
                    throw new RuntimeException((string) ($exception->errorInfo[2] ?? $exception->getMessage()), previous: $exception);
                }
                if ($this->isConstraintViolation($exception)) {
                    throw new BusinessException('Payment confirmation conflict detected', previous: $exception);
                }
                throw $exception;
            }
        });
    }

    private function isRecordedLiveTransfer(PaymentRecord $paymentRecord, int $transactionId): bool
    {
        // A locking read sees a delivery committed while this webhook waited for the invoice lock.
        return PaymentTransaction::where('payment_record_id', $paymentRecord->payment_record_id)
            ->where('sepay_transaction_id', (string) $transactionId)
            ->lockForUpdate()->first() !== null;
    }

    private function validateSepaySecret(?string $secretKeyHeader): void
    {
        Sepay::validateSepaySecret($secretKeyHeader);
    }

    private function validateIncomingTransfer(?array $request): void
    {
        Sepay::validateIncomingTransfer($request, 'payments');
    }

    private function parsePaymentOwnerId(string $value): int
    {
        // Long.parseLong accepts signed decimal digits, but not whitespace or hexadecimal.
        $ascii = preg_replace_callback('/\p{Nd}/u', static function (array $match): string {
            $code = mb_ord($match[0]);
            if ($code > 65535) {
                return $match[0];
            }
            $zero = $code;
            while ($zero > 0 && preg_match('/^\p{Nd}$/u', mb_chr($zero - 1))) {
                $zero--;
            }

            return (string) (($code - $zero) % 10);
        }, $value) ?? $value;
        $digits = ltrim(ltrim($ascii, '+-'), '0');
        $bound = str_starts_with($ascii, '-') ? '9223372036854775808' : '9223372036854775807';
        if (! preg_match('/^[+-]?[0-9]+$/D', $ascii) || strlen($digits) > 19
            || (strlen($digits) === 19 && strcmp($digits, $bound) > 0)) {
            throw new InvalidArgumentException('For input string: "'.$value.'"');
        }

        return (int) $ascii;
    }

    private function isConstraintViolation(QueryException $exception): bool
    {
        $state = (string) ($exception->errorInfo[0] ?? $exception->getCode());
        $code = (int) ($exception->errorInfo[1] ?? 0);

        return in_array(substr($state, 0, 2), ['22', '23'], true)
            || ($state === '01000' && $code === 1265)
            || ($state === 'HY000' && in_array($code, [1364, 1366, 3819], true));
    }

    private function toResponseWithTransactions(PaymentRecord $paymentRecord): array
    {
        $transactions = $this->paymentTransactionRepository
            ->findByPaymentRecord_PaymentRecordIdOrderByTransactionDateDesc($paymentRecord->payment_record_id);

        return $this->paymentRecordMapper->toResponse($paymentRecord, $transactions);
    }

    private function findCurrentAccountOrThrow(): Account
    {
        $principal = CurrentUser::fromRequest();
        if ($principal === null) {
            throw new BusinessException('Authenticated account is required');
        }

        return $this->accountRepository->findById($principal->accountId)
            ?? throw new ResourceNotFoundException('Account not found with id: '.$principal->accountId);
    }

    private function validateExactAmount(?string $receivedAmount, ?string $expectedAmount): void
    {
        if ($receivedAmount === null) {
            throw new BusinessException('Received amount is required');
        }
        if ($expectedAmount === null || BigDecimal::of($expectedAmount)->compareTo(BigDecimal::zero()) <= 0) {
            throw new BusinessException('Medical record has no payable requests');
        }
        if (BigDecimal::of($receivedAmount)->compareTo($expectedAmount) !== 0) {
            throw new BusinessException('Received amount must match medical record total price');
        }
    }

    private function propagateInternalRequestPayments(int $medicalRecordId): void
    {
        $labTests = $this->labTestRequestRepository->findByMedRecord_MedicalRecordId($medicalRecordId);
        foreach ($labTests as $labTest) {
            $labTest->setAttribute('payment_status', PaymentStatus::PAID);
            $labTest->setAttribute('paid_at', now());
            $this->labTestRequestRepository->save($labTest);
        }

        $serviceRequests = $this->medicalServiceRequestRepository->findByMedRecord_MedicalRecordId($medicalRecordId);
        foreach ($serviceRequests as $serviceRequest) {
            $serviceRequest->setAttribute('payment_status', PaymentStatus::PAID);
            $serviceRequest->setAttribute('paid_at', now());
            $this->medicalServiceRequestRepository->save($serviceRequest);
        }
    }

    private function isCurrentUserPatient(): bool
    {
        $role = CurrentUser::fromRequest()?->role;
        $role = str_starts_with($role ?? '', 'ROLE_') ? substr($role, 5) : $role;

        // QUIRK-01: ADMIN inherits PATIENT authority and enters the same ownership filter.
        return in_array($role, ['PATIENT', 'ADMIN'], true);
    }

    private function findCurrentPatientOrThrow(): Patient
    {
        $email = CurrentUser::fromRequest()?->email;

        return $this->patientRepository->findByAccount_Email($email)
            ?? throw new ResourceNotFoundException('Patient profile not found for account: '.$email);
    }
}
