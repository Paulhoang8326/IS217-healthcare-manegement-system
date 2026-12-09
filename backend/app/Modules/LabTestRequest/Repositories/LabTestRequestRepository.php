<?php

namespace App\Modules\LabTestRequest\Repositories;

use App\Enums\LabTestRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\LabTestRequest;
use App\Modules\LabTestRequest\Resources\LabTestRequestResponse;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use InvalidArgumentException;

class LabTestRequestRepository
{
    private const RELATIONS = ['medRecord.patient', 'items.labTest'];

    public function findById(int $id): ?LabTestRequest
    {
        return LabTestRequest::with(self::RELATIONS)->find($id);
    }

    public function findByIdForUpdate(int $id): ?LabTestRequest
    {
        return LabTestRequest::whereKey($id)->lockForUpdate()->first();
    }

    public function save(LabTestRequest $request): LabTestRequest
    {
        if (! $request->exists || $request->isDirty()) {
            $request->save();
        }

        return $request;
    }

    /** @return Collection<int, LabTestRequest> */
    public function findByMedRecord_MedicalRecordId(int $id): Collection
    {
        return LabTestRequest::with(self::RELATIONS)->where('med_record_id', $id)->get();
    }

    public function findPageByMedRecord_MedicalRecordId(int $id, SpringPage $page): array
    {
        return $this->page(LabTestRequest::where('med_record_id', $id), $page);
    }

    public function findByMedRecord_MedicalRecordIdAndStatus(int $id, LabTestRequestStatus $status, SpringPage $page): array
    {
        return $this->page(LabTestRequest::where('med_record_id', $id)->where('status', $status->value), $page);
    }

    public function findByPaymentStatus(PaymentStatus $paymentStatus, SpringPage $page): array
    {
        return $this->page(LabTestRequest::where('payment_status', $paymentStatus->value), $page);
    }

    public function findByStatusAndPaymentStatus(LabTestRequestStatus $status, PaymentStatus $paymentStatus, SpringPage $page): array
    {
        return $this->page(LabTestRequest::where('status', $status->value)->where('payment_status', $paymentStatus->value), $page);
    }

    /** @param Builder<LabTestRequest> $query */
    private function page(Builder $query, SpringPage $page): array
    {
        $columns = [
            'labTestRequestId' => 'lab_test_request_id', 'medRecord.medicalRecordId' => 'med_record_id',
            'medRecord_medicalRecordId' => 'med_record_id', 'medRecordMedicalRecordId' => 'med_record_id',
            'requestCode' => 'request_code', 'status' => 'status', 'paymentStatus' => 'payment_status',
            'totalPrice' => 'total_price', 'note' => 'note', 'createdAt' => 'created_at',
            'updatedAt' => 'updated_at', 'paidAt' => 'paid_at',
        ];
        foreach ($page->getSort() as $order) {
            $property = $order['property'];
            $column = $columns[$property] ?? throw new InvalidArgumentException("No property '$property' found for type 'LabTestRequest'");
            $direction = $order['direction'];
            // Oracle sorts nulls last for ASC and first for DESC.
            $query->orderByRaw($column.' IS NULL '.$direction);
            if ($order['ignoreCase'] && in_array($column, ['request_code', 'note'], true)) {
                $query->orderByRaw('LOWER('.$column.') '.$direction);
            } else {
                $query->orderBy($column, $direction);
            }
        }

        $content = $query->with(self::RELATIONS)->offset($page->getOffset())->limit($page->getPageSize())->get();

        return $page->toArray($content->map(LabTestRequestResponse::toResponse(...))->all(), $query->toBase()->getCountForPagination());
    }
}
