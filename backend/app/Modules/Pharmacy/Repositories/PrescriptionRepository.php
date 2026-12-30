<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\Prescription;
use App\Models\PrescriptionDetail;
use App\Shared\Support\JavaDate;
use DateTimeImmutable;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

class PrescriptionRepository
{
    /** @return Collection<int, Prescription> */
    public function findAllByIsActiveOrderByCreatedAtDesc(int $isActive, ?int $patientId = null): Collection
    {
        return $this->withRelations()
            ->where('is_active', $isActive)
            ->when($patientId !== null, fn ($query) => $query->whereHas(
                'medicalRecord', fn ($record) => $record->where('patient_id', $patientId)
            ))
            ->orderBy('created_at', 'desc')
            ->get();
    }

    /** @param array<string, mixed> $snapshot */
    public function recordHistory(array $snapshot, ?DateTimeInterface $dispensedAt): void
    {
        DB::table('prescription_history')->insert([
            'prescription_id' => $snapshot['prescriptionId'],
            'med_record_id' => $snapshot['medicalRecordId'],
            'dispensed_at' => $dispensedAt,
            'snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        ]);
    }

    /** @return list<array<string, mixed>> */
    public function patientHistory(int $patientId, ?int $prescriptionId = null, ?int $medicalRecordId = null): array
    {
        // Match the original visit even if the prescription ID has since been reused.
        $query = DB::table('prescription_history as h')
            ->join('medical_record as mr', 'mr.med_record_id', '=', 'h.med_record_id')
            ->where('mr.patient_id', $patientId)
            ->orderByDesc('h.dispensed_at')
            ->orderByDesc('h.history_id');

        if ($prescriptionId !== null) {
            $query->where('h.prescription_id', $prescriptionId)->limit(1);
        }
        if ($medicalRecordId !== null) {
            $query->where('h.med_record_id', $medicalRecordId)->limit(1);
        }

        return $query->get(['h.history_id', 'h.dispensed_at', 'h.snapshot'])
            ->map(static function (object $row): array {
                $snapshot = json_decode($row->snapshot, true, flags: JSON_THROW_ON_ERROR);
                $snapshot['historyId'] = (int) $row->history_id;
                $snapshot['dispensedAt'] = $row->dispensed_at === null
                    ? null : JavaDate::localDateTime(new DateTimeImmutable($row->dispensed_at));

                return $snapshot;
            })->all();
    }

    public function findActiveForUpdate(int $id): ?Prescription
    {
        return $this->withRelations()->whereKey($id)->where('is_active', 1)->lockForUpdate()->first();
    }

    public function findByPrescriptionIdAndIsActive(int $prescriptionId, int $isActive): ?Prescription
    {
        return $this->withRelations()
            ->where('prescription_id', $prescriptionId)
            ->where('is_active', $isActive)
            ->first();
    }

    public function findByMedicalRecord_MedicalRecordIdAndIsActive(int $medicalRecordId, int $isActive): ?Prescription
    {
        return $this->withRelations()
            ->where('med_record_id', $medicalRecordId)
            ->where('is_active', $isActive)
            ->first();
    }

    public function existsByMedicalRecord_MedicalRecordIdAndIsActive(int $medicalRecordId, int $isActive): bool
    {
        return Prescription::where('med_record_id', $medicalRecordId)
            ->where('is_active', $isActive)
            ->exists();
    }

    public function save(Prescription $prescription): Prescription
    {
        $prescription->save();

        return $prescription;
    }

    /**
     * Replaces all PrescriptionDetail rows for a prescription (emulates JPA CascadeType.ALL + orphanRemoval = true).
     *
     * @param  list<PrescriptionDetail>  $details
     */
    public function replaceDetails(Prescription $prescription, array $details): void
    {
        PrescriptionDetail::where('prescription_id', $prescription->prescription_id)->delete();

        foreach ($details as $detail) {
            $detail->prescription()->associate($prescription);
            $detail->save();
        }

        $prescription->setRelation('prescriptionDetails', new Collection($details));
    }

    /**
     * @return Builder<Prescription>
     */
    private function withRelations(): Builder
    {
        return Prescription::with([
            'medicalRecord.patient',
            'prescriptionDetails' => static function (HasMany $query): void {
                $query->orderBy('prescription_detail_id', 'asc')->with('medicine');
            },
            'paymentRecord',
        ]);
    }
}
