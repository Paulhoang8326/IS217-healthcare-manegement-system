<?php

namespace App\Modules\MedicalServiceRequest\Repositories;

use App\Enums\MedicalServiceRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\MedicalServiceRequest;
use App\Modules\MedicalServiceRequest\Resources\MedicalServiceRequestResponse;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use InvalidArgumentException;

class MedicalServiceRequestRepository
{
    private const RELATIONS = ['medRecord.patient', 'items.medicalService'];

    public function findById(int $id): ?MedicalServiceRequest
    {
        return MedicalServiceRequest::find($id);
    }

    public function findByIdForUpdate(int $id): ?MedicalServiceRequest
    {
        return MedicalServiceRequest::whereKey($id)->lockForUpdate()->first();
    }

    public function save(MedicalServiceRequest $request): MedicalServiceRequest
    {
        if (! $request->exists || $request->isDirty()) {
            $request->save();
        }

        return $request;
    }

    public function findByMedRecord_MedicalRecordId(int $id, SpringPage $page): array
    {
        return $this->page(MedicalServiceRequest::where('medical_service_request.med_record_id', $id), $page);
    }

    public function findByMedRecord_MedicalRecordIdAndStatus(int $id, MedicalServiceRequestStatus $status, SpringPage $page): array
    {
        return $this->page(MedicalServiceRequest::where('medical_service_request.med_record_id', $id)
            ->where('medical_service_request.status', $status->value), $page);
    }

    public function findByPaymentStatus(PaymentStatus $status, SpringPage $page): array
    {
        return $this->page(MedicalServiceRequest::where('medical_service_request.payment_status', $status->value), $page);
    }

    public function findByStatusAndPaymentStatus(MedicalServiceRequestStatus $status, PaymentStatus $payment, SpringPage $page): array
    {
        return $this->page(MedicalServiceRequest::where('medical_service_request.status', $status->value)
            ->where('medical_service_request.payment_status', $payment->value), $page);
    }

    /** @param Builder<MedicalServiceRequest> $query */
    private function page(Builder $query, SpringPage $page): array
    {
        $requestColumns = [
            'medServiceRequestId' => 'med_ser_req_id', 'medRecord.medicalRecordId' => 'med_record_id',
            'medRecord_medicalRecordId' => 'med_record_id', 'medRecordMedicalRecordId' => 'med_record_id',
            'requestCode' => 'request_code', 'status' => 'status', 'paymentStatus' => 'payment_status',
            'totalPrice' => 'total_price', 'currency' => 'currency', 'note' => 'note', 'createdAt' => 'created_at',
            'updatedAt' => 'updated_at', 'confirmedAt' => 'confirmed_at', 'cancelledAt' => 'cancelled_at',
            'paidAt' => 'paid_at',
        ];
        $relatedColumns = [
            'medRecord.status' => 'medical_record.status',
            'medRecord.initialDiagnosis' => 'medical_record.initial_diagnosis',
            'medRecord.conclusionType' => 'medical_record.conclusion_type',
            'medRecord.totalPrice' => 'medical_record.total_price',
            'medRecord.createdAt' => 'medical_record.created_at',
            'medRecord.updatedAt' => 'medical_record.updated_at',
            'medRecord.completedAt' => 'medical_record.completed_at',
            'medRecord.lockedAt' => 'medical_record.locked_at',
            'medRecord.versionNumber' => 'medical_record.version_number',
            'medRecord.patient.patientId' => 'medical_record.patient_id',
            'medRecord.patient.fullName' => 'patient.full_name',
            'medRecord.patient.dateOfBirth' => 'patient.date_of_birth',
        ];
        $textColumns = ['medical_service_request.request_code', 'medical_service_request.note',
            'medical_service_request.currency', 'medical_record.initial_diagnosis', 'patient.full_name'];
        $query->select('medical_service_request.*');
        $joinedRecord = false;
        $joinedPatient = false;

        foreach ($page->getSort() as $order) {
            $property = $order['property'];
            $column = $relatedColumns[$property] ?? (isset($requestColumns[$property])
                ? 'medical_service_request.'.$requestColumns[$property]
                : throw new InvalidArgumentException("No property '$property' found for type 'MedicalServiceRequest'"));
            $needsPatient = str_starts_with($column, 'patient.');
            if (! $joinedRecord && ($needsPatient || str_starts_with($column, 'medical_record.'))) {
                $query->join('medical_record', 'medical_record.med_record_id', '=', 'medical_service_request.med_record_id');
                $joinedRecord = true;
            }
            if ($needsPatient && ! $joinedPatient) {
                $query->join('patient', 'patient.patient_id', '=', 'medical_record.patient_id');
                $joinedPatient = true;
            }

            $direction = $order['direction'];
            // Match Oracle's null positioning for explicit sorts.
            $query->orderByRaw($column.' IS NULL '.$direction);
            if ($order['ignoreCase'] && in_array($column, $textColumns, true)) {
                $query->orderByRaw('LOWER('.$column.') '.$direction);
            } else {
                $query->orderBy($column, $direction);
            }
        }

        $total = $query->toBase()->getCountForPagination();
        $content = $query->with(self::RELATIONS)->offset($page->getOffset())->limit($page->getPageSize())->get();

        return $page->toArray($content->map(MedicalServiceRequestResponse::toResponse(...))->all(), $total);
    }
}
