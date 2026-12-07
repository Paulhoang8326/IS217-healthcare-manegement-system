<?php

namespace App\Modules\MedicalRecord\Repositories;

use App\Enums\MedicalRecordStatus;
use App\Models\MedicalRecord;
use App\Shared\Support\OptimisticLock;
use Illuminate\Database\Eloquent\Collection;

class MedicalRecordRepository
{
    public function findById(int $id): ?MedicalRecord
    {
        return MedicalRecord::find($id);
    }

    public function existsByAppointment_AppointmentId(int $id): bool
    {
        return MedicalRecord::where('appointment_id', $id)->exists();
    }

    public function saveAndFlush(MedicalRecord $record): MedicalRecord
    {
        return $this->save($record);
    }

    /** @return Collection<int, MedicalRecord> */
    public function findAllByFilters(?int $patientId, ?int $doctorId, ?MedicalRecordStatus $status, ?string $fromDate, ?string $toDate): Collection
    {
        return MedicalRecord::query()
            ->when($patientId !== null, fn ($q) => $q->where('patient_id', $patientId))
            ->when($doctorId !== null, fn ($q) => $q->where('doctor_id', $doctorId))
            ->when($status !== null, fn ($q) => $q->where('status', $status->value))
            ->when($fromDate !== null, fn ($q) => $q->where('created_at', '>=', $fromDate))
            ->when($toDate !== null, fn ($q) => $q->where('created_at', '<', $toDate))
            ->orderByDesc('created_at')->get();
    }

    public function findByIdForUpdate(int $medicalRecordId): ?MedicalRecord
    {
        return MedicalRecord::whereKey($medicalRecordId)->lockForUpdate()->first();
    }

    public function save(MedicalRecord $medicalRecord): MedicalRecord
    {
        if (! $medicalRecord->exists) {
            $medicalRecord->save();
        } elseif ($medicalRecord->isDirty()) {
            $dispatcher = $medicalRecord::getEventDispatcher();
            $dispatcher?->until('eloquent.saving: '.$medicalRecord::class, $medicalRecord);
            $dispatcher?->until('eloquent.updating: '.$medicalRecord::class, $medicalRecord);
            $version = OptimisticLock::update(
                $medicalRecord->getTable(),
                $medicalRecord->getKeyName(),
                (int) $medicalRecord->getKey(),
                (int) $medicalRecord->getRawOriginal('version_number'),
                $medicalRecord->getDirty(),
                $medicalRecord->getConnection()
            );
            $medicalRecord->setAttribute('version_number', $version);
            $medicalRecord->syncChanges();
            $medicalRecord->syncOriginal();
            $dispatcher?->dispatch('eloquent.updated: '.$medicalRecord::class, $medicalRecord);
            $dispatcher?->dispatch('eloquent.saved: '.$medicalRecord::class, $medicalRecord);
        }

        return $medicalRecord;
    }
}
