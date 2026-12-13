<?php

namespace App\Modules\Pharmacy\Repositories;

use App\Models\Prescription;
use App\Models\PrescriptionDetail;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PrescriptionRepository
{
    /** @return Collection<int, Prescription> */
    public function findAllByIsActiveOrderByCreatedAtDesc(int $isActive): Collection
    {
        return $this->withRelations()
            ->where('is_active', $isActive)
            ->orderBy('created_at', 'desc')
            ->get();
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
