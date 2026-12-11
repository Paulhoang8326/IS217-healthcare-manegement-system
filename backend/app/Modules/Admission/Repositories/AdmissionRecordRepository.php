<?php

namespace App\Modules\Admission\Repositories;

use App\Models\AdmissionRecord;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use RuntimeException;

class AdmissionRecordRepository
{
    /** @return Collection<int, AdmissionRecord> */
    public function findAllByAdmissionRequest_AdmissionId(int $admissionId): Collection
    {
        return AdmissionRecord::with('admissionRequest')->where('admission_id', $admissionId)->get();
    }

    public function findById(int $id): ?AdmissionRecord
    {
        return AdmissionRecord::find($id);
    }

    public function save(AdmissionRecord $record): AdmissionRecord
    {
        try {
            $record->save();
        } catch (QueryException $exception) {
            $message = (string) ($exception->errorInfo[2] ?? '');
            // QUIRK-NEW: Oracle's oversized blood pressure error uses the generic 500 handler.
            if ((int) ($exception->errorInfo[1] ?? 0) === 1406 && str_contains($message, "'blood_pressure'")) {
                throw new RuntimeException($message, previous: $exception);
            }
            throw $exception;
        }

        return $record;
    }
}
