<?php

namespace App\Modules\MedicalServiceRequest\Services;

use App\Enums\MedicalServiceRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\MedicalRecord;
use App\Models\MedicalServiceRequest;
use App\Models\MedicalServiceRequestItem;
use App\Models\MedicalServiceResult;
use App\Modules\MedicalRecord\Services\MedicalRecordBillingService;
use App\Modules\MedicalRecord\Services\MedicalRecordWorkflowService;
use App\Modules\MedicalServiceRequest\Repositories\MedicalRecordRepository;
use App\Modules\MedicalServiceRequest\Repositories\MedicalServiceRepository;
use App\Modules\MedicalServiceRequest\Repositories\MedicalServiceRequestRepository;
use App\Modules\MedicalServiceRequest\Repositories\MedicalServiceResultRepository;
use App\Modules\MedicalServiceRequest\Resources\MedicalServiceRequestResponse;
use App\Modules\MedicalServiceRequest\Resources\MedicalServiceResultResponse;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\SpringPage;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class MedicalServiceRequestService
{
    public function __construct(
        private MedicalServiceRequestRepository $requestRepository,
        private MedicalServiceResultRepository $resultRepository,
        private MedicalRecordRepository $medicalRecordRepository,
        private MedicalServiceRepository $medicalServiceRepository,
        private MedicalRecordBillingService $billing,
        private MedicalRecordWorkflowService $workflow,
    ) {}

    public function createRequest(array $body): array
    {
        return DB::transaction(function () use ($body): array {
            $record = $this->findMedicalRecordForUpdate($body['medRecordId']);
            $this->workflow->validateCanCreateRequest($record);

            if (empty($body['medServiceIds'])) {
                throw new BusinessException('At least one medical service must be selected');
            }

            $request = new MedicalServiceRequest([
                'med_record_id' => $record->med_record_id,
                'note' => $body['note'] ?? null,
                'request_code' => strtoupper(substr((string) Str::uuid(), 0, 10)),
            ]);
            $request->setRelation('medRecord', $record);
            try {
                // Java inserts with no items/total before visiting catalog entries.
                $this->requestRepository->save($request);
            } catch (QueryException $exception) {
                $message = (string) ($exception->errorInfo[2] ?? '');
                // QUIRK-NEW: An oversized note raises the generic 500 in the Oracle baseline.
                if ((int) ($exception->errorInfo[1] ?? 0) === 1406 && str_contains($message, "'note'")) {
                    throw new RuntimeException($message, previous: $exception);
                }
                throw $exception;
            }

            $items = new Collection;
            $total = BigDecimal::zero();
            foreach ($body['medServiceIds'] as $id) {
                $service = $this->medicalServiceRepository->findById($id)
                    ?? throw new ResourceNotFoundException('Medical Service not found with id: '.$id);

                if ($service->is_active === 0) {
                    throw new BusinessException('Medical service '.$service->medical_service_name.' is not active');
                }

                $price = BigDecimal::of($service->getAttribute('price') ?? '0');
                $item = new MedicalServiceRequestItem(['med_service_id' => $service->med_service_id, 'snapshot_price' => (string) $price]);
                $item->setRelation('medicalService', $service);
                $items->push($item);
                $total = $total->plus($price);
            }

            try {
                $request->items()->saveMany($items);
            } catch (QueryException $exception) {
                // QUIRK-NEW: A duplicate composite item fails Hibernate's merge and surfaces as 500.
                if ((int) ($exception->errorInfo[1] ?? 0) === 1062) {
                    throw new RuntimeException('Duplicate medical service request item', previous: $exception);
                }
                throw $exception;
            }
            $request->setRelation('items', $items);
            $request->setAttribute('total_price', (string) $total);
            $this->requestRepository->save($request);
            $this->billing->syncBilling($record->med_record_id);

            return MedicalServiceRequestResponse::toResponse($request);
        });
    }

    public function getRequestById(int $id): array
    {
        $request = $this->findRequest($id);
        $record = $this->medicalRecordRepository->findById($request->med_record_id)
            ?? throw new ResourceNotFoundException('Medical Record not found with id: '.$request->med_record_id);
        $request->setRelation('medRecord', $record);

        return MedicalServiceRequestResponse::toResponse($request);
    }

    public function getRequests(?int $medRecordId, ?MedicalServiceRequestStatus $status, SpringPage $page): array
    {
        // QUIRK-NEW [QN-24]: Only the global list filters by payment status.
        return match (true) {
            $medRecordId !== null && $status !== null => $this->requestRepository->findByMedRecord_MedicalRecordIdAndStatus($medRecordId, $status, $page),
            $medRecordId !== null => $this->requestRepository->findByMedRecord_MedicalRecordId($medRecordId, $page),
            $status !== null => $this->requestRepository->findByStatusAndPaymentStatus($status, PaymentStatus::PAID, $page),
            default => $this->requestRepository->findByPaymentStatus(PaymentStatus::PAID, $page),
        };
    }

    public function updateStatus(int $id, array $body): array
    {
        return DB::transaction(function () use ($id, $body): array {
            $request = $this->findRequest($id);
            $currentStatus = $request->getAttribute('status');
            $newStatus = MedicalServiceRequestStatus::from($body['status']);

            // Java reads the request without a lock here; Workflow locks the medical record.
            $this->workflow->validateCanUpdateRequest($request->medRecord);

            if ($currentStatus === MedicalServiceRequestStatus::RESULT_AVAILABLE) {
                throw new BusinessException('Cannot update status from '.$currentStatus->value);
            }
            if ($newStatus !== MedicalServiceRequestStatus::SAMPLE_COLLECTED) {
                throw new BusinessException('Medical service request status can only be updated to SAMPLE_COLLECTED manually');
            }

            $request->setAttribute('status', $newStatus);
            $this->requestRepository->save($request);
            $this->billing->syncBilling($request->med_record_id);

            return MedicalServiceRequestResponse::toResponse($request);
        });
    }

    public function createResult(int $requestId, array $body): array
    {
        return DB::transaction(function () use ($requestId, $body): array {
            $request = $this->requestRepository->findByIdForUpdate($requestId)
                ?? throw new ResourceNotFoundException('Medical Service Request not found with id: '.$requestId);
            $record = $this->findMedicalRecordForUpdate($request->med_record_id);
            $this->workflow->validateCanUpdateRequest($record);

            if ($this->resultRepository->findByMedicalServiceRequest_MedServiceRequestId($requestId) !== null) {
                throw new BusinessException('Result already exists for this request');
            }
            if ($request->getAttribute('status') !== MedicalServiceRequestStatus::SAMPLE_COLLECTED) {
                throw new BusinessException('Request must be marked SAMPLE_COLLECTED before adding result');
            }

            $result = new MedicalServiceResult(['med_ser_req_id' => $requestId, 'result_data' => $body['resultData']]);
            $request->setAttribute('status', MedicalServiceRequestStatus::RESULT_AVAILABLE);
            $this->requestRepository->save($request);
            $this->resultRepository->save($result);
            $this->workflow->completeIfReady($record->med_record_id);

            return MedicalServiceResultResponse::toResponse($result);
        });
    }

    public function updateResult(int $id, array $body): array
    {
        return DB::transaction(function () use ($id, $body): array {
            $result = $this->resultRepository->findById($id)
                ?? throw new ResourceNotFoundException('Medical Service Result not found with id: '.$id);
            $this->workflow->validateCanUpdateRequest($result->medicalServiceRequest->medRecord);
            $result->setAttribute('result_data', $body['resultData']);

            return MedicalServiceResultResponse::toResponse($this->resultRepository->save($result));
        });
    }

    public function getResultByRequestId(int $id): array
    {
        $result = $this->resultRepository->findByMedicalServiceRequest_MedServiceRequestId($id)
            ?? throw new ResourceNotFoundException('Medical Service Result not found for request id: '.$id);

        return MedicalServiceResultResponse::toResponse($result);
    }

    private function findRequest(int $id): MedicalServiceRequest
    {
        return $this->requestRepository->findById($id)
            ?? throw new ResourceNotFoundException('Medical Service Request not found with id: '.$id);
    }

    private function findMedicalRecordForUpdate(int $id): MedicalRecord
    {
        return $this->medicalRecordRepository->findByIdForUpdate($id)
            ?? throw new ResourceNotFoundException('Medical Record not found with id: '.$id);
    }
}
