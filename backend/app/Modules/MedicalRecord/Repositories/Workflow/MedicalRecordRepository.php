<?php

namespace App\Modules\MedicalRecord\Repositories\Workflow;

use App\Models\MedicalRecord;
use App\Shared\Support\OptimisticLock;

class MedicalRecordRepository
{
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
                $medicalRecord->getConnection(),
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
