<?php

namespace App\Modules\Payment\Repositories;

use App\Enums\AppointmentStatus;
use App\Enums\PaymentStatus;
use App\Models\PaymentRecord;
use Illuminate\Database\Eloquent\Collection;

class PaymentRecordRepository
{
    public function findById(int $paymentRecordId): ?PaymentRecord
    {
        return PaymentRecord::with(['medicalRecord.patient', 'appointment.patient', 'prescription.medicalRecord.patient'])
            ->find($paymentRecordId);
    }

    public function findByMedicalRecordIdForUpdate(int $medicalRecordId): ?PaymentRecord
    {
        return PaymentRecord::where('med_record_id', $medicalRecordId)->lockForUpdate()->first()?->setDateFormat('Y-m-d H:i:s.u');
    }

    public function findByPrescriptionIdForUpdate(int $prescriptionId): ?PaymentRecord
    {
        return PaymentRecord::where('prescription_id', $prescriptionId)->lockForUpdate()->first()?->setDateFormat('Y-m-d H:i:s.u');
    }

    public function save(PaymentRecord $paymentRecord): PaymentRecord
    {
        $paymentRecord->save();

        return $paymentRecord;
    }

    /** @return Collection<int, PaymentRecord> */
    public function findAllByFilters(?PaymentStatus $paymentStatus, ?int $appointmentId, ?int $medicalRecordId): Collection
    {
        return PaymentRecord::query()
            ->select('payment_record.*')
            ->leftJoin('appointment', 'appointment.appointment_id', '=', 'payment_record.appointment_id')
            ->leftJoin('medical_record', 'medical_record.med_record_id', '=', 'payment_record.med_record_id')
            ->when($paymentStatus !== null, fn ($query) => $query->where('payment_record.payment_status', $paymentStatus->value))
            // Keep void bookings in history, but never count them as open receivables.
            ->when($paymentStatus === PaymentStatus::UNPAID, fn ($query) => $query
                ->where(fn ($q) => $q->whereNull('payment_record.appointment_id')
                    ->orWhereNotIn('appointment.status', [
                        AppointmentStatus::CANCELLED->value,
                        AppointmentStatus::PAYMENT_EXPIRED->value,
                    ])))
            ->when($appointmentId !== null, fn ($query) => $query->where('appointment.appointment_id', $appointmentId))
            ->when($medicalRecordId !== null, fn ($query) => $query->where('medical_record.med_record_id', $medicalRecordId))
            ->with(['medicalRecord.patient', 'appointment.patient', 'prescription.medicalRecord.patient'])
            ->get();
    }
}
