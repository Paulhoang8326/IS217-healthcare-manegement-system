<?php

namespace App\Modules\Admission\Services;

use App\Enums\AdmissionStatus;
use App\Enums\BedStatus;
use App\Enums\MedicalRecordStatus;
use App\Models\AdmissionRecord;
use App\Models\AdmissionRequest;
use App\Modules\Admission\Repositories\AdmissionRecordRepository;
use App\Modules\Admission\Repositories\AdmissionRequestRepository;
use App\Modules\Admission\Repositories\BedRepository;
use App\Modules\Admission\Repositories\MedicalRecordRepository;
use App\Modules\Admission\Repositories\PatientRepository;
use App\Modules\Admission\Resources\AdmissionRecordResponse;
use App\Modules\Admission\Resources\AdmissionRequestResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\JavaDate;
use Brick\Math\BigDecimal;
use DateTimeImmutable;
use Illuminate\Support\Facades\DB;

class AdmissionService
{
    public function __construct(
        private AdmissionRequestRepository $admissionRequestRepository,
        private AdmissionRecordRepository $admissionRecordRepository,
        private PatientRepository $patientRepository,
        private MedicalRecordRepository $medicalRecordRepository,
        private BedRepository $bedRepository,
    ) {}

    public function getAll(): array
    {
        return $this->admissionRequestRepository->findAll()->map(AdmissionRequestResponse::toResponse(...))->all();
    }

    public function getById(int $admissionId): array
    {
        return AdmissionRequestResponse::toResponse($this->findAdmissionOrThrow($admissionId));
    }

    public function getByPatientId(int $patientId): array
    {
        if (! $this->patientRepository->existsById($patientId)) {
            throw new ResourceNotFoundException('Patient not found with id: '.$patientId);
        }

        // QUIRK-NEW: Java returns admissions for the requested patient without comparing the principal.
        return $this->admissionRequestRepository->findAllByPatient_PatientId($patientId)
            ->map(AdmissionRequestResponse::toResponse(...))->all();
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            $patient = $this->patientRepository->findById($request['patientId'])
                ?? throw new ResourceNotFoundException('Patient not found with id: '.$request['patientId']);

            $medicalRecord = $this->medicalRecordRepository->findById($request['medRecordId'])
                ?? throw new ResourceNotFoundException('Medical record not found with id: '.$request['medRecordId']);

            // QUIRK-NEW: Java checks only COMPLETED here, even for a different patient or conclusion.
            if ($medicalRecord->getAttribute('status') !== MedicalRecordStatus::COMPLETED) {
                throw new BusinessException('Medical record must be COMPLETED before requesting admission');
            }

            if ($this->admissionRequestRepository->existsByMedicalRecord_MedicalRecordId($request['medRecordId'])) {
                throw new DuplicateResourceException('This medical record already has an admission request');
            }

            $bed = $this->bedRepository->findById($request['bedId'])
                ?? throw new ResourceNotFoundException('Bed not found with id: '.$request['bedId']);

            $bedStatus = $bed->getAttribute('status');
            if ($bedStatus !== BedStatus::AVAILABLE) {
                throw new BusinessException('Bed is not available, current status: '.$bedStatus->value);
            }

            if ($request['dischargeDate'] !== null && $request['dischargeDate'] <= $request['admissionDate']) {
                throw new BusinessException('Discharge date must be after admission date');
            }

            $admission = new AdmissionRequest([
                'admission_date' => $request['admissionDate'],
                'discharge_date' => $request['dischargeDate'],
                'status' => AdmissionStatus::PENDING,
            ]);
            $admission->patient()->associate($patient);
            $admission->medicalRecord()->associate($medicalRecord);
            $admission->bed()->associate($bed);

            return AdmissionRequestResponse::toResponse($this->admissionRequestRepository->save($admission));
        });
    }

    public function updateStatus(int $admissionId, array $request): array
    {
        return DB::transaction(function () use ($admissionId, $request): array {
            $admission = $this->findAdmissionOrThrow($admissionId);
            $next = AdmissionStatus::from($request['status']);
            $this->validateStatusTransition($admission->getAttribute('status'), $next);

            match ($next) {
                AdmissionStatus::ADMITTED => $this->handleAdmit($admission),
                AdmissionStatus::DISCHARGED => $this->handleDischarge($admission, $request['dischargeDate']),
                AdmissionStatus::CANCELLED => $this->handleCancel($admission),
                default => throw new BusinessException('Invalid status: '.$next->value),
            };

            $admission->setAttribute('status', $next);

            return AdmissionRequestResponse::toResponse($this->admissionRequestRepository->save($admission));
        });
    }

    public function getRecords(int $admissionId): array
    {
        $this->findAdmissionOrThrow($admissionId);

        return $this->admissionRecordRepository->findAllByAdmissionRequest_AdmissionId($admissionId)
            ->map(AdmissionRecordResponse::toResponse(...))->all();
    }

    public function createRecord(int $admissionId, array $request): array
    {
        return DB::transaction(function () use ($admissionId, $request): array {
            $admission = $this->findAdmissionOrThrow($admissionId);
            $status = $admission->getAttribute('status');
            if ($status !== AdmissionStatus::ADMITTED) {
                throw new BusinessException('Vital signs can only be recorded when the patient is admitted. Current status: '.$status->value);
            }

            $record = new AdmissionRecord([
                'blood_pressure' => $request['bloodPressure'],
                'heart_rate' => $request['heartRate'],
                'temperature' => $request['temperature'],
            ]);
            $record->admissionRequest()->associate($admission);

            return AdmissionRecordResponse::toResponse($this->admissionRecordRepository->save($record));
        });
    }

    public function updateRecord(int $recordId, array $request): array
    {
        return DB::transaction(function () use ($recordId, $request): array {
            $record = $this->admissionRecordRepository->findById($recordId)
                ?? throw new ResourceNotFoundException('Admission record not found with id: '.$recordId);

            // QUIRK-NEW: Updates only reject DISCHARGED, while new records require ADMITTED.
            if ($record->admissionRequest->getAttribute('status') === AdmissionStatus::DISCHARGED) {
                throw new BusinessException('Cannot edit records of a closed admission');
            }

            $record->fill([
                'blood_pressure' => $request['bloodPressure'],
                'heart_rate' => $request['heartRate'],
                'temperature' => $request['temperature'],
            ]);

            return AdmissionRecordResponse::toResponse($this->admissionRecordRepository->save($record));
        });
    }

    private function validateStatusTransition(AdmissionStatus $current, AdmissionStatus $next): void
    {
        $valid = match ($current) {
            AdmissionStatus::PENDING => $next === AdmissionStatus::ADMITTED || $next === AdmissionStatus::CANCELLED,
            AdmissionStatus::ADMITTED => $next === AdmissionStatus::DISCHARGED,
            default => false,
        };

        if (! $valid) {
            throw new BusinessException('Cannot transition status from '.$current->value.' to '.$next->value);
        }
    }

    private function handleAdmit(AdmissionRequest $admission): void
    {
        $bed = $admission->bed;
        $status = $bed->getAttribute('status');
        if ($status !== BedStatus::AVAILABLE) {
            throw new BusinessException('Bed is no longer available, status: '.$status->value);
        }

        $bed->setAttribute('status', BedStatus::OCCUPIED);
        $this->bedRepository->save($bed);
    }

    private function handleDischarge(AdmissionRequest $admission, ?string $dischargeDate): void
    {
        if ($dischargeDate === null) {
            throw new BusinessException('Discharge date is required upon discharge');
        }
        $admissionDate = $admission->getAttribute('admission_date');
        if ($dischargeDate <= JavaDate::localDate($admissionDate)) {
            throw new BusinessException('Discharge date must be after admission date');
        }

        $days = (int) DateTimeImmutable::createFromInterface($admissionDate)
            ->diff(new DateTimeImmutable($dischargeDate))->days;
        $bed = $admission->bed;
        $admission->discharge_date = $dischargeDate;
        $admission->setAttribute('total_price', (string) BigDecimal::of($bed->getAttribute('price'))->multipliedBy($days));

        $bed->setAttribute('status', BedStatus::AVAILABLE);
        $this->bedRepository->save($bed);
    }

    private function handleCancel(AdmissionRequest $admission): void
    {
        $bed = $admission->bed;
        // QUIRK-NEW: A PENDING request releases an occupied bed even if another request occupied it.
        if ($bed->getAttribute('status') === BedStatus::OCCUPIED) {
            $bed->setAttribute('status', BedStatus::AVAILABLE);
            $this->bedRepository->save($bed);
        }
    }

    private function findAdmissionOrThrow(int $id): AdmissionRequest
    {
        return $this->admissionRequestRepository->findById($id)
            ?? throw new ResourceNotFoundException('Admission request not found with id: '.$id);
    }
}
