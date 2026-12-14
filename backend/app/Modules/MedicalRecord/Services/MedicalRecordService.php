<?php

namespace App\Modules\MedicalRecord\Services;

use App\Enums\AppointmentStatus;
use App\Enums\MedicalRecordConclusionType;
use App\Enums\MedicalRecordStatus;
use App\Models\Appointment;
use App\Models\Doctor;
use App\Models\MedicalRecord;
use App\Models\Patient;
use App\Modules\MedicalRecord\Repositories\AccountRepository;
use App\Modules\MedicalRecord\Repositories\AppointmentRepository;
use App\Modules\MedicalRecord\Repositories\DoctorRepository;
use App\Modules\MedicalRecord\Repositories\MedicalRecordRepository;
use App\Modules\MedicalRecord\Repositories\PatientRepository;
use App\Modules\MedicalRecord\Resources\MedicalRecordResponse;
use App\Shared\Auth\CurrentUser;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\JavaDate;
use App\Shared\Support\OptimisticLock;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class MedicalRecordService
{
    public function __construct(
        private MedicalRecordRepository $medicalRecordRepository,
        private AppointmentRepository $appointmentRepository,
        private DoctorRepository $doctorRepository,
        private AccountRepository $accountRepository,
        private PatientRepository $patientRepository,
        private MedicalRecordBillingService $medicalRecordBillingService,
        private MedicalRecordWorkflowService $medicalRecordWorkflowService,
    ) {}

    public function createFromAppointment(int $appointmentId, array $request): array
    {
        return DB::transaction(function () use ($appointmentId, $request): array {
            $appointment = $this->appointmentRepository->findById($appointmentId)
                ?? throw new ResourceNotFoundException('Appointment not found with id: '.$appointmentId);
            if ($appointment->getAttribute('status') !== AppointmentStatus::IN_PROGRESS) {
                throw new BusinessException('Medical record can only be created for appointments in progress');
            }
            if ($this->medicalRecordRepository->existsByAppointment_AppointmentId($appointmentId)) {
                throw new DuplicateResourceException('Medical record already exists for appointment id: '.$appointmentId);
            }
            $doctor = $this->hasAuthority('ADMIN') ? $appointment->doctorSchedule->doctor : $this->findCurrentDoctorOrThrow();
            if (! $this->hasAuthority('ADMIN') && $doctor->doctor_id !== $appointment->doctorSchedule->doctor_id) {
                throw new BusinessException('Doctor is not allowed to access this appointment');
            }
            $record = new MedicalRecord([
                'appointment_id' => $appointmentId, 'doctor_id' => $doctor->doctor_id, 'patient_id' => $appointment->patient_id,
                'initial_diagnosis' => $request['initialDiagnosis'], 'clinical_notes' => $request['clinicalNotes'] ?? null,
                'treatment_plan' => $request['treatmentPlan'] ?? null, 'status' => MedicalRecordStatus::DRAFT, 'total_price' => '0.00',
            ]);
            try {
                $this->medicalRecordRepository->saveAndFlush($record);
                $this->medicalRecordBillingService->initializePaymentRecord($record);

                return MedicalRecordResponse::toResponse($record);
            } catch (QueryException $e) {
                $state = (string) ($e->errorInfo[0] ?? $e->getCode());
                $code = (int) ($e->errorInfo[1] ?? 0);
                if (in_array(substr($state, 0, 2), ['22', '23'], true)
                    || ($state === '01000' && $code === 1265)
                    || ($state === 'HY000' && in_array($code, [1364, 1366, 3819], true))) {
                    // QUIRK-NEW: Java reports every integrity failure during creation as a duplicate appointment record.
                    throw new DuplicateResourceException('Medical record already exists for appointment id: '.$appointmentId, previous: $e);
                }
                throw $e;
            }
        });
    }

    public function getById(int $medicalRecordId): array
    {
        // QUIRK-NEW: Java does not check ownership for detail reads (QN-06).
        return MedicalRecordResponse::toResponse($this->findMedicalRecordOrThrow($medicalRecordId));
    }

    public function getAll(?int $patientId, ?int $doctorId, ?MedicalRecordStatus $status, ?string $date): array
    {
        // QUIRK-01: ADMIN also has PATIENT authority and enters this filter.
        if ($this->hasAuthority('PATIENT')) {
            $currentPatientId = $this->findCurrentPatientOrThrow()->patient_id;
            if ($patientId !== null && $patientId !== $currentPatientId) {
                throw new BusinessException("Patient is not allowed to access other patients' medical records");
            }
            $patientId = $currentPatientId;
        }
        $from = $date === null ? null : Carbon::parse($date)->startOfDay();
        $records = $this->medicalRecordRepository->findAllByFilters($patientId, $doctorId, $status,
            $from?->format('Y-m-d H:i:s'), $from?->copy()->addDay()->format('Y-m-d H:i:s'));

        return $records->map(fn (MedicalRecord $record) => MedicalRecordResponse::toResponse($record))->all();
    }

    public function update(int $medicalRecordId, array $request): array
    {
        return DB::transaction(function () use ($medicalRecordId, $request): array {
            $record = $this->findMedicalRecordOrThrow($medicalRecordId);
            $this->validateMedicalRecordAccess($record);
            $this->validateEditableState($record);
            OptimisticLock::assertVersion($request['version'], (int) $record->version_number);
            foreach (['initialDiagnosis' => 'initial_diagnosis', 'clinicalConclusion' => 'clinical_conclusion',
                'conclusionType' => 'conclusion_type', 'clinicalNotes' => 'clinical_notes', 'treatmentPlan' => 'treatment_plan'] as $field => $column) {
                if (($request[$field] ?? null) !== null) {
                    $record->setAttribute($column, $request[$field]);
                }
            }
            $this->medicalRecordRepository->save($record);
            // QUIRK-NEW: Java maps version/updatedAt before the workflow's final commit flush.
            $responseVersion = $record->version_number;
            $responseUpdatedAt = JavaDate::localDateTime($record->getAttribute('updated_at'));
            // QUIRK-NEW: Hibernate still exposes an empty diagnosis before Oracle reloads it as null.
            $responseDiagnosis = $record->initial_diagnosis;
            $this->medicalRecordWorkflowService->completeIfReady($medicalRecordId);

            $response = MedicalRecordResponse::toResponse($record->refresh());
            $response['initialDiagnosis'] = $responseDiagnosis;
            $response['version'] = $responseVersion;
            $response['updatedAt'] = $responseUpdatedAt;

            return $response;
        });
    }

    public function complete(int $medicalRecordId): array
    {
        return DB::transaction(function () use ($medicalRecordId): array {
            $record = $this->findMedicalRecordForUpdateOrThrow($medicalRecordId);
            $this->validateMedicalRecordAccess($record);
            $this->validateEditableState($record);
            $this->medicalRecordWorkflowService->validateReadyToComplete($record);
            $record->setAttribute('status', MedicalRecordStatus::COMPLETED);
            $record->setAttribute('completed_at', now());
            $appointment = $record->appointment;
            $appointment->setAttribute('status', AppointmentStatus::COMPLETED);
            // QUIRK-NEW: Java builds the DTO before commit advances @Version and @PreUpdate.
            $response = MedicalRecordResponse::toResponse($record);
            $this->medicalRecordRepository->save($record);
            $this->appointmentRepository->save($appointment);

            return $response;
        });
    }

    public function lock(int $medicalRecordId): array
    {
        return DB::transaction(function () use ($medicalRecordId): array {
            $record = $this->findMedicalRecordForUpdateOrThrow($medicalRecordId);
            $this->validateMedicalRecordAccess($record);
            if ($record->getAttribute('status') !== MedicalRecordStatus::COMPLETED) {
                throw new BusinessException('Only completed medical records can be locked');
            }
            $record->setAttribute('status', MedicalRecordStatus::LOCKED);
            $record->setAttribute('locked_at', now());
            // QUIRK-NEW: Java builds the DTO before commit advances @Version and @PreUpdate.
            $response = MedicalRecordResponse::toResponse($record);
            $this->medicalRecordRepository->save($record);

            return $response;
        });
    }

    public function validateEligibleForAdmission(int $medicalRecordId): void
    {
        if ($this->findMedicalRecordOrThrow($medicalRecordId)->getAttribute('conclusion_type') !== MedicalRecordConclusionType::ADMISSION_REQUIRED) {
            throw new BusinessException('Medical record is not eligible for admission request');
        }
    }

    private function findMedicalRecordOrThrow(int $id): MedicalRecord
    {
        return $this->medicalRecordRepository->findById($id)
            ?? throw new ResourceNotFoundException('Medical record not found with id: '.$id);
    }

    private function findMedicalRecordForUpdateOrThrow(int $id): MedicalRecord
    {
        return $this->medicalRecordRepository->findByIdForUpdate($id)
            ?? throw new ResourceNotFoundException('Medical record not found with id: '.$id);
    }

    private function findCurrentDoctorOrThrow(): Doctor
    {
        $email = CurrentUser::fromRequest()?->email;
        $account = $this->accountRepository->findByEmail($email)
            ?? throw new ResourceNotFoundException('Account not found with email: '.$email);
        $doctor = $this->doctorRepository->findByAccount_AccountId($account->account_id);
        if ($doctor === null || ! $doctor->isActive()) {
            throw new ResourceNotFoundException('Doctor profile not found for account: '.$email);
        }

        return $doctor;
    }

    private function findCurrentPatientOrThrow(): Patient
    {
        $email = CurrentUser::fromRequest()?->email;

        return $this->patientRepository->findByAccount_Email($email)
            ?? throw new ResourceNotFoundException('Patient profile not found for account: '.$email);
    }

    private function hasAuthority(string $role): bool
    {
        $current = CurrentUser::fromRequest()?->role;
        $current = str_starts_with($current ?? '', 'ROLE_') ? substr($current, 5) : $current;

        return $current === $role || ($current === 'ADMIN' && in_array($role, ['RECEPTIONIST', 'DOCTOR', 'PATIENT', 'ACCOUNTANT'], true));
    }

    private function validateMedicalRecordAccess(MedicalRecord $record): void
    {
        if ($this->hasAuthority('ADMIN') || $this->hasAuthority('RECEPTIONIST')) {
            return;
        }
        if ($this->hasAuthority('PATIENT')) {
            if ($this->findCurrentPatientOrThrow()->patient_id !== $record->patient_id) {
                throw new BusinessException('Patient is not allowed to access this medical record');
            }

            return;
        }
        if ($this->findCurrentDoctorOrThrow()->doctor_id !== $record->doctor_id) {
            throw new BusinessException('Doctor is not allowed to access this medical record');
        }
    }

    private function validateEditableState(MedicalRecord $record): void
    {
        if (! in_array($record->getAttribute('status'), [MedicalRecordStatus::DRAFT, MedicalRecordStatus::IN_PROGRESS, MedicalRecordStatus::COMPLETED], true)) {
            throw new BusinessException('Medical record is not editable');
        }
    }
}
