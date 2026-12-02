<?php

namespace App\Modules\MedicalRecord\Services;

use App\Enums\AppointmentStatus;
use App\Enums\LabTestRequestStatus;
use App\Enums\MedicalRecordStatus;
use App\Enums\MedicalServiceRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\MedicalRecord;
use App\Modules\MedicalRecord\Repositories\Workflow\AppointmentRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\LabTestRequestRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\MedicalRecordRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\MedicalServiceRequestRepository;
use App\Modules\MedicalRecord\Repositories\Workflow\PaymentRecordRepository;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class MedicalRecordWorkflowService
{
    public function __construct(
        private MedicalRecordRepository $medicalRecordRepository,
        private LabTestRequestRepository $labTestRequestRepository,
        private MedicalServiceRequestRepository $medicalServiceRequestRepository,
        private PaymentRecordRepository $paymentRecordRepository,
        private AppointmentRepository $appointmentRepository,
    ) {}

    public function validateCanCreateRequest(?MedicalRecord $medicalRecord): void
    {
        $lockedMedicalRecord = $this->lockMedicalRecord($medicalRecord);
        if ($lockedMedicalRecord->getAttribute('status') !== MedicalRecordStatus::DRAFT) {
            throw new BusinessException('Requests can only be created while medical record is DRAFT');
        }
    }

    public function validateCanUpdateRequest(?MedicalRecord $medicalRecord): void
    {
        $lockedMedicalRecord = $this->lockMedicalRecord($medicalRecord);
        if ($lockedMedicalRecord->getAttribute('status') !== MedicalRecordStatus::IN_PROGRESS) {
            throw new BusinessException('Requests can only be updated after medical record payment is recorded');
        }

        $medicalRecordId = (int) $lockedMedicalRecord->getKey();
        $paymentRecord = $this->paymentRecordRepository->findByMedicalRecord_MedicalRecordId($medicalRecordId);
        if ($paymentRecord === null) {
            throw new ResourceNotFoundException('Medical record payment record not found for id: '.$medicalRecordId);
        }

        if ($paymentRecord->getAttribute('payment_status') !== PaymentStatus::PAID) {
            throw new BusinessException('Medical record must be fully paid before updating requests');
        }
    }

    public function validateReadyToComplete(MedicalRecord $medicalRecord): void
    {
        $status = $medicalRecord->getAttribute('status');
        if ($status !== MedicalRecordStatus::IN_PROGRESS && $status !== MedicalRecordStatus::DRAFT) {
            throw new BusinessException('Only in-progress or draft medical records can be completed');
        }

        $medicalRecordId = $medicalRecord->getKey();
        if (! $this->allRequestsHaveResults($medicalRecordId === null ? null : (int) $medicalRecordId)) {
            throw new BusinessException('All lab test and medical service requests must have results before completion');
        }
    }

    public function completeIfReady(int $medicalRecordId): void
    {
        DB::transaction(function () use ($medicalRecordId): void {
            $medicalRecord = $this->medicalRecordRepository->findByIdForUpdate($medicalRecordId);
            if ($medicalRecord === null) {
                throw new ResourceNotFoundException('Medical record not found with id: '.$medicalRecordId);
            }

            $status = $medicalRecord->getAttribute('status');
            if (($status !== MedicalRecordStatus::IN_PROGRESS && $status !== MedicalRecordStatus::DRAFT)
                || ! $this->allRequestsHaveResults($medicalRecordId)) {
                return;
            }

            $medicalRecord->setAttribute('status', MedicalRecordStatus::COMPLETED);
            $medicalRecord->setAttribute('completed_at', now());
            $this->medicalRecordRepository->save($medicalRecord);

            $appointment = $this->appointmentRepository->findById((int) $medicalRecord->getAttribute('appointment_id'));
            if ($appointment !== null && $appointment->getRawOriginal('status') !== AppointmentStatus::COMPLETED->value) {
                $appointment->setAttribute('status', AppointmentStatus::COMPLETED);
                $this->appointmentRepository->save($appointment);
            }
        });
    }

    private function allRequestsHaveResults(?int $medicalRecordId): bool
    {
        // QUIRK-NEW: Counts only requests != RESULT_AVAILABLE; 0 requests or DRAFT status still satisfies completion (QN-07).
        return $this->labTestRequestRepository->countByMedRecord_MedicalRecordIdAndStatusNot(
            $medicalRecordId,
            LabTestRequestStatus::RESULT_AVAILABLE,
        ) === 0
            && $this->medicalServiceRequestRepository->countByMedRecord_MedicalRecordIdAndStatusNot(
                $medicalRecordId,
                MedicalServiceRequestStatus::RESULT_AVAILABLE,
            ) === 0;
    }

    private function lockMedicalRecord(?MedicalRecord $medicalRecord): MedicalRecord
    {
        if ($medicalRecord === null || $medicalRecord->getKey() === null) {
            throw new ResourceNotFoundException('Medical record not found');
        }

        $medicalRecordId = (int) $medicalRecord->getKey();

        return $this->medicalRecordRepository->findByIdForUpdate($medicalRecordId)
            ?? throw new ResourceNotFoundException('Medical record not found with id: '.$medicalRecordId);
    }
}
