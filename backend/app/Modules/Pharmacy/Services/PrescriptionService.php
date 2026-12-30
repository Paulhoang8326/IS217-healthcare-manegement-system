<?php

namespace App\Modules\Pharmacy\Services;

use App\Enums\MedicalRecordStatus;
use App\Enums\PaymentStatus;
use App\Models\MedicalRecord;
use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Models\Patient;
use App\Models\PaymentRecord;
use App\Models\Prescription;
use App\Modules\Pharmacy\Repositories\MedicalRecordRepository;
use App\Modules\Pharmacy\Repositories\MedicineLotRepository;
use App\Modules\Pharmacy\Repositories\MedicineRepository;
use App\Modules\Pharmacy\Repositories\PatientRepository;
use App\Modules\Pharmacy\Repositories\PaymentRecordRepository;
use App\Modules\Pharmacy\Repositories\PrescriptionRepository;
use App\Modules\Pharmacy\Resources\PrescriptionDetailResponse;
use App\Modules\Pharmacy\Resources\PrescriptionResponse;
use App\Shared\Auth\CurrentUser;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\JavaDate;
use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;

class PrescriptionService
{
    public function __construct(
        private PrescriptionRepository $prescriptionRepository,
        private MedicalRecordRepository $medicalRecordRepository,
        private MedicineRepository $medicineRepository,
        private MedicineLotRepository $medicineLotRepository,
        private PaymentRecordRepository $paymentRecordRepository,
        private PatientRepository $patientRepository,
    ) {}

    /**
     * @return list<array<string, mixed>>
     */
    public function getAllPrescriptions(): array
    {
        $patientId = $this->isCurrentUserPatient() ? $this->findCurrentPatientOrThrow()->patient_id : null;
        $active = $this->prescriptionRepository->findAllByIsActiveOrderByCreatedAtDesc(1, $patientId)
            ->map(static fn (Prescription $prescription): array => PrescriptionResponse::toResponse($prescription))
            ->values()
            ->all();

        if ($patientId === null || ! $this->isPatientAccount()) {
            return $active;
        }

        return array_merge($active, $this->prescriptionRepository->patientHistory($patientId));
    }

    /**
     * @return array<string, mixed>
     */
    public function getPrescriptionById(int $id): array
    {
        $prescription = $this->prescriptionRepository->findByPrescriptionIdAndIsActive($id, 1);
        if ($prescription === null) {
            return $this->latestPatientHistory(prescriptionId: $id)
                ?? throw new ResourceNotFoundException('Prescription not found with id: '.$id);
        }
        $this->validatePrescriptionAccess($prescription);

        return PrescriptionResponse::toResponse($prescription);
    }

    /**
     * @return array<string, mixed>
     */
    public function getPrescriptionByMedicalRecordId(int $medicalRecordId): array
    {
        $prescription = $this->prescriptionRepository
            ->findByMedicalRecord_MedicalRecordIdAndIsActive($medicalRecordId, 1);
        if ($prescription === null) {
            return $this->latestPatientHistory(medicalRecordId: $medicalRecordId)
                ?? throw new ResourceNotFoundException('Prescription not found with medical record id: '.$medicalRecordId);
        }

        $this->validatePrescriptionAccess($prescription);

        return PrescriptionResponse::toResponse($prescription);
    }

    /**
     * @param  array<string, mixed>  $request
     * @return array<string, mixed>
     */
    public function createPrescription(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $medicalRecord = $this->findMedicalRecordForUpdateOrThrow($request['medicalRecordId']);

            $this->validateMedicalRecordCompleted($medicalRecord);
            $this->validatePrescriptionNotExists($request['medicalRecordId']);
            $details = $this->validatePrescriptionDetails($request['details']);

            $deactivated = $this->prescriptionRepository
                ->findByMedicalRecord_MedicalRecordIdAndIsActive($request['medicalRecordId'], 0);

            if ($deactivated !== null) {
                // QUIRK-NEW: Dispensed prescriptions also set is_active = 0, so re-creating for the same medical record reactivates that row and preserves its existing PAID invoice and totalPrice.
                $responseUpdatedAt = JavaDate::localDateTime($deactivated->getAttribute('updated_at'));
                $hadPaymentRecord = $deactivated->paymentRecord !== null;

                $deactivated->is_active = 1;
                $deactivated->note = PrescriptionResponse::normalize($request['note']);
                $savedPrescription = $this->prescriptionRepository->save($deactivated);
                $this->addPrescriptionDetails($savedPrescription, $details);
                $this->createOrUpdatePrescriptionPayment($savedPrescription, $hadPaymentRecord);

                $response = PrescriptionResponse::toResponse($savedPrescription);
                // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
                $response['updatedAt'] = $responseUpdatedAt;

                return $response;
            }

            $prescription = PrescriptionResponse::toEntity($request, $medicalRecord);
            $savedPrescription = $this->prescriptionRepository->save($prescription);
            $this->addPrescriptionDetails($savedPrescription, $details);

            // QUIRK-NEW: Java creates PaymentRecord without syncing the inverse @OneToOne(mappedBy = "prescription") on a brand-new Prescription, so 201 returns null paymentStatus/totalPrice while DB persists UNPAID.
            $savedPrescription->setRelation('paymentRecord', null);
            $this->createOrUpdatePrescriptionPayment($savedPrescription, false);

            return PrescriptionResponse::toResponse($savedPrescription);
        });
    }

    /**
     * @param  array<string, mixed>  $request
     * @return array<string, mixed>
     */
    public function updatePrescription(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $prescription = $this->findActivePrescriptionById($id);
            $responseUpdatedAt = JavaDate::localDateTime($prescription->getAttribute('updated_at'));
            $hadPaymentRecord = $prescription->paymentRecord !== null;

            $medicalRecord = $this->findMedicalRecordForUpdateOrThrow($request['medicalRecordId']);

            $this->validateMedicalRecordCompleted($medicalRecord);
            $details = $this->validatePrescriptionDetails($request['details']);

            if ($prescription->med_record_id !== $request['medicalRecordId']
                && $this->prescriptionRepository->existsByMedicalRecord_MedicalRecordIdAndIsActive($request['medicalRecordId'], 1)) {
                throw new BusinessException('Prescription already exists for this medical record');
            }

            $prescription->medicalRecord()->associate($medicalRecord);
            PrescriptionResponse::updateEntityFromRequest($request, $prescription);

            $updatedPrescription = $this->prescriptionRepository->save($prescription);
            $this->addPrescriptionDetails($updatedPrescription, $details);
            $this->createOrUpdatePrescriptionPayment($updatedPrescription, $hadPaymentRecord);

            $response = PrescriptionResponse::toResponse($updatedPrescription);
            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function deactivatePrescription(int $id): array
    {
        return DB::transaction(function () use ($id): array {
            $prescription = $this->findActivePrescriptionById($id);
            $responseUpdatedAt = JavaDate::localDateTime($prescription->getAttribute('updated_at'));

            $prescription->is_active = 0;
            $deactivatedPrescription = $this->prescriptionRepository->save($prescription);

            $response = PrescriptionResponse::toResponse($deactivatedPrescription);
            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function dispensePrescription(int $id): array
    {
        return DB::transaction(function () use ($id): array {
            $prescription = $this->prescriptionRepository->findActiveForUpdate($id)
                ?? throw new ResourceNotFoundException('Prescription not found with id: '.$id);
            $responseUpdatedAt = JavaDate::localDateTime($prescription->getAttribute('updated_at'));

            $paymentRecord = $this->paymentRecordRepository->findByPrescription_PrescriptionId($id)
                ?? throw new BusinessException('Hóa đơn thanh toán cho đơn thuốc này không tồn tại.');

            if ($paymentRecord->getAttribute('payment_status') !== PaymentStatus::PAID) {
                throw new BusinessException('Đơn thuốc chưa được thanh toán. Vui lòng thanh toán trước khi cấp phát.');
            }

            $today = today()->toDateString();

            foreach ($prescription->prescriptionDetails as $detail) {
                $medicine = $detail->medicine;
                $requiredQty = (int) $detail->quantity;

                $lots = $this->medicineLotRepository->findAllByMedicineIdAndIsActiveForUpdate(
                    (int) $medicine->medicine_id,
                    1,
                );

                // QUIRK-NEW: Dispense accepts lots with null expiryDate (sorting them last), unlike validatePrescriptionDetails which excludes null expiryDate.
                $eligibleLots = $lots
                    ->filter(static function (MedicineLot $lot) use ($today): bool {
                        if ((int) $lot->quantity <= 0) {
                            return false;
                        }
                        $expiryDate = JavaDate::localDate($lot->getAttribute('expiry_date'));

                        return $expiryDate === null || $expiryDate >= $today;
                    })
                    ->values()
                    ->all();

                usort($eligibleLots, static function (MedicineLot $l1, MedicineLot $l2): int {
                    $d1 = JavaDate::localDate($l1->getAttribute('expiry_date'));
                    $d2 = JavaDate::localDate($l2->getAttribute('expiry_date'));
                    if ($d1 === null && $d2 === null) {
                        return 0;
                    }
                    if ($d1 === null) {
                        return 1;
                    }
                    if ($d2 === null) {
                        return -1;
                    }

                    return strcmp($d1, $d2);
                });

                $totalStock = 0;
                foreach ($eligibleLots as $lot) {
                    $totalStock += (int) $lot->quantity;
                }

                if ($requiredQty > $totalStock) {
                    throw new BusinessException(
                        "Dược phẩm '{$medicine->medicine_name}' không đủ tồn kho khả dụng để cấp phát. Yêu cầu: {$requiredQty}, Có sẵn: {$totalStock}"
                    );
                }

                $remainingToDeduct = $requiredQty;
                foreach ($eligibleLots as $lot) {
                    if ($remainingToDeduct <= 0) {
                        break;
                    }

                    $currentLotQty = (int) $lot->quantity;
                    if ($currentLotQty >= $remainingToDeduct) {
                        $lot->quantity = $currentLotQty - $remainingToDeduct;
                        $remainingToDeduct = 0;
                    } else {
                        $lot->quantity = 0;
                        $remainingToDeduct -= $currentLotQty;
                    }
                    $this->medicineLotRepository->save($lot);
                }
            }

            $prescription->is_active = 0;
            $savedPrescription = $this->prescriptionRepository->save($prescription);

            $response = PrescriptionResponse::toResponse($savedPrescription);
            // A later prescription on this visit can replace every detail on the original row.
            $this->prescriptionRepository->recordHistory($response, now());
            // QUIRK-NEW: Java maps response before commit flush triggers @PreUpdate, so updatedAt returns the previous value while DB stores now().
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    private function findActivePrescriptionById(int $id): Prescription
    {
        return $this->prescriptionRepository->findByPrescriptionIdAndIsActive($id, 1)
            ?? throw new ResourceNotFoundException('Prescription not found with id: '.$id);
    }

    private function findMedicalRecordForUpdateOrThrow(int $medicalRecordId): MedicalRecord
    {
        return $this->medicalRecordRepository->findByIdForUpdate($medicalRecordId)
            ?? throw new ResourceNotFoundException('Medical record not found with id: '.$medicalRecordId);
    }

    private function findActiveMedicineById(int $medicineId): Medicine
    {
        return $this->medicineRepository->findByMedicineIdAndIsActive($medicineId, 1)
            ?? throw new ResourceNotFoundException('Medicine not found with id: '.$medicineId);
    }

    private function validateMedicalRecordCompleted(MedicalRecord $medicalRecord): void
    {
        if ($medicalRecord->getAttribute('status') !== MedicalRecordStatus::COMPLETED) {
            throw new BusinessException('Only completed medical records can have prescriptions');
        }
    }

    private function validatePrescriptionNotExists(int $medicalRecordId): void
    {
        if ($this->prescriptionRepository->existsByMedicalRecord_MedicalRecordIdAndIsActive($medicalRecordId, 1)) {
            throw new BusinessException('Prescription already exists for this medical record');
        }
    }

    /**
     * @param  ?list<array<string, mixed>>  $details
     * @return list<array<string, mixed>>
     */
    private function validatePrescriptionDetails(?array $details): array
    {
        if ($details === null || $details === []) {
            throw new BusinessException('Prescription details must not be empty');
        }

        $today = today()->toDateString();

        // QUIRK-NEW: Duplicate medicines across detail rows are validated individually without summing requested quantities.
        foreach ($details as $index => $detail) {
            if (($detail['quantity'] ?? null) === null || $detail['quantity'] < 1) {
                throw new BusinessException('Prescription detail quantity must be greater than or equal to 1');
            }

            $medicineId = $detail['medicineId'];
            $medicine = $this->findActiveMedicineById($medicineId);
            $quantity = $this->calculateQuantity($detail, $medicine);

            $lots = $this->medicineLotRepository->findAllByMedicineIdAndIsActiveForUpdate($medicineId, 1);

            // QUIRK-NEW: Validation only sums active lots with non-null expiryDate >= today, differing from dispensePrescription.
            $totalStock = 0;
            foreach ($lots as $lot) {
                $expiryDate = JavaDate::localDate($lot->getAttribute('expiry_date'));
                if ($expiryDate !== null && $expiryDate >= $today) {
                    $totalStock += (int) $lot->quantity;
                }
            }

            if ($quantity > $totalStock) {
                throw new BusinessException(
                    "Dược phẩm '{$medicine->medicine_name}' không đủ tồn kho khả dụng. Tồn kho thực tế: {$totalStock}, Yêu cầu kê đơn: {$quantity}"
                );
            }

            $details[$index]['quantity'] = $quantity;
        }

        return $details;
    }

    /** @param array<string, mixed> $detail */
    private function calculateQuantity(array $detail, Medicine $medicine): int
    {
        if (! preg_match('/^([0-9]+(?:[.,][0-9]+)?)\s*(.*)$/uD', trim($detail['dosage']), $dosage)) {
            throw new BusinessException('Liều dùng phải là số đơn vị thuốc mỗi lần dùng.');
        }

        $dose = BigDecimal::of(str_replace(',', '.', $dosage[1]));
        if (! $dose->isPositive()) {
            throw new BusinessException('Liều dùng phải lớn hơn 0.');
        }

        $frequency = mb_strtolower(trim($detail['frequency']));
        if ($frequency === 'daily') {
            $timesPerDay = '1';
        } elseif (preg_match('/^ngày\s+([0-9]+)\s*lần$/uD', $frequency, $times)
            || preg_match('~^([0-9]+)(?:\s*lần(?:\s*/\s*ngày)?|\s*x)?$~uD', $frequency, $times)) {
            $timesPerDay = $times[1];
        } else {
            throw new BusinessException('Tần suất phải là số lần dùng mỗi ngày.');
        }

        if (! preg_match('/^([0-9]+)\s*(?:ngày|days?|d)?$/iuD', trim($detail['duration']), $days)) {
            throw new BusinessException('Thời gian uống phải là số ngày.');
        }

        $doses = BigDecimal::of($timesPerDay)->multipliedBy($days[1]);
        if (! $doses->isPositive()) {
            throw new BusinessException('Số lần dùng mỗi ngày và số ngày phải lớn hơn 0.');
        }

        $doseUnit = $this->normalizeUnit($dosage[2]);
        $stockUnit = $this->normalizeUnit($medicine->unit);
        // Legacy mg prescriptions contain no conversion from mass to tablet count.
        if ($doseUnit === 'mg' && $stockUnit === 'viên') {
            return $detail['quantity'];
        }
        if ($doseUnit !== '' && $doseUnit !== $stockUnit) {
            throw new BusinessException('Đơn vị liều dùng phải khớp với đơn vị thuốc trong kho.');
        }

        $quantity = $dose->multipliedBy($doses)->strippedOfTrailingZeros();
        if ($quantity->getScale() !== 0 || $quantity->isGreaterThan(2_147_483_647)) {
            throw new BusinessException('Số lượng phát phải là số nguyên dương hợp lệ.');
        }

        return $quantity->toInt();
    }

    private function normalizeUnit(string $unit): string
    {
        $unit = mb_strtolower(trim($unit));

        return $unit === 'tablet' ? 'viên' : $unit;
    }

    /**
     * @param  list<array<string, mixed>>  $detailRequests
     */
    private function addPrescriptionDetails(Prescription $prescription, array $detailRequests): void
    {
        $details = [];
        foreach ($detailRequests as $detailRequest) {
            $medicine = $this->findActiveMedicineById($detailRequest['medicineId']);
            $details[] = PrescriptionDetailResponse::toEntity($detailRequest, $prescription, $medicine);
        }

        $this->prescriptionRepository->replaceDetails($prescription, $details);
    }

    private function createOrUpdatePrescriptionPayment(Prescription $prescription, bool $hadPaymentRecord): void
    {
        $totalPrice = BigDecimal::zero();
        foreach ($prescription->prescriptionDetails as $detail) {
            $sellingPrice = $detail->medicine?->getAttributes()['selling_price'] ?? null;
            if ($sellingPrice !== null && $sellingPrice !== '') {
                $totalPrice = $totalPrice->plus(
                    BigDecimal::of((string) $sellingPrice)->multipliedBy((int) $detail->quantity)
                );
            }
        }

        $paymentRecord = $this->paymentRecordRepository
            ->findByPrescription_PrescriptionId((int) $prescription->prescription_id);

        if ($paymentRecord === null) {
            $paymentRecord = new PaymentRecord;
            $paymentRecord->prescription()->associate($prescription);
            $paymentRecord->setAttribute('request_code', 'PR-'.$prescription->prescription_id);
            $paymentRecord->setAttribute('total_price', (string) $totalPrice);
            $paymentRecord->setAttribute('received_amount', (string) BigDecimal::zero());
            $paymentRecord->setAttribute('payment_status', PaymentStatus::UNPAID);
        } else {
            // QUIRK-NEW: PAID prescription invoices keep their existing totalPrice even when details are updated or the prescription is reactivated.
            if ($paymentRecord->getAttribute('payment_status') !== PaymentStatus::PAID
                && $this->hasAmountChanged($paymentRecord->getRawOriginal('total_price'), $totalPrice)) {
                $paymentRecord->setAttribute('total_price', (string) $totalPrice);
            }
        }

        $savedPaymentRecord = $this->paymentRecordRepository->save($paymentRecord);
        if ($hadPaymentRecord) {
            $prescription->setRelation('paymentRecord', $savedPaymentRecord);
        }
    }

    private function hasAmountChanged(mixed $currentAmount, BigDecimal $newAmount): bool
    {
        if ($currentAmount === null || $currentAmount === '') {
            return true;
        }

        return BigDecimal::of((string) $currentAmount)->compareTo($newAmount) !== 0;
    }

    private function isPatientAccount(): bool
    {
        // QUIRK-01: The inherited PATIENT authority on ADMIN does not grant access to patient history.
        return in_array(CurrentUser::fromRequest()?->role, ['PATIENT', 'ROLE_PATIENT'], true);
    }

    /** @return array<string, mixed>|null */
    private function latestPatientHistory(?int $prescriptionId = null, ?int $medicalRecordId = null): ?array
    {
        if (! $this->isPatientAccount()) {
            return null;
        }

        $patientId = $this->findCurrentPatientOrThrow()->patient_id;

        return $this->prescriptionRepository->patientHistory($patientId, $prescriptionId, $medicalRecordId)[0] ?? null;
    }

    private function isCurrentUserPatient(): bool
    {
        $role = CurrentUser::fromRequest()?->role;
        if ($role === null) {
            return false;
        }

        $authority = str_starts_with($role, 'ROLE_') ? $role : 'ROLE_'.$role;

        // QUIRK-NEW: Java checks ROLE_PATIENT authority without excluding ROLE_ADMIN, and JwtFilter (QUIRK-01) grants ROLE_PATIENT to ROLE_ADMIN.
        return $authority === 'ROLE_PATIENT' || $authority === 'ROLE_ADMIN';
    }

    private function findCurrentPatientOrThrow(): Patient
    {
        $email = CurrentUser::fromRequest()?->getName();

        return $this->patientRepository->findByAccount_Email($email)
            ?? throw new ResourceNotFoundException('Patient profile not found for account: '.$email);
    }

    private function validatePrescriptionAccess(Prescription $prescription): void
    {
        if ($this->isCurrentUserPatient()) {
            $currentPatient = $this->findCurrentPatientOrThrow();
            $prescriptionPatient = $prescription->medicalRecord?->patient;
            if ($prescriptionPatient === null || $prescriptionPatient->patient_id !== $currentPatient->patient_id) {
                throw new BusinessException('Patient is not allowed to access this prescription');
            }
        }
    }
}
