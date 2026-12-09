<?php

namespace App\Modules\LabTestRequest\Services;

use App\Enums\LabTestRequestStatus;
use App\Enums\PaymentStatus;
use App\Models\LabTestRequest;
use App\Models\LabTestRequestItem;
use App\Models\LabTestResult;
use App\Models\MedicalRecord;
use App\Modules\LabTestRequest\Repositories\LabTestRepository;
use App\Modules\LabTestRequest\Repositories\LabTestRequestRepository;
use App\Modules\LabTestRequest\Repositories\LabTestResultRepository;
use App\Modules\LabTestRequest\Repositories\MedicalRecordRepository;
use App\Modules\LabTestRequest\Resources\LabTestRequestResponse;
use App\Modules\LabTestRequest\Resources\LabTestResultResponse;
use App\Modules\MedicalRecord\Services\MedicalRecordBillingService;
use App\Modules\MedicalRecord\Services\MedicalRecordWorkflowService;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use App\Shared\Support\SpringPage;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class LabTestRequestService
{
    public function __construct(
        private LabTestRequestRepository $labTestRequestRepository,
        private LabTestResultRepository $labTestResultRepository,
        private MedicalRecordRepository $medicalRecordRepository,
        private LabTestRepository $labTestRepository,
        private MedicalRecordBillingService $medicalRecordBillingService,
        private MedicalRecordWorkflowService $medicalRecordWorkflowService,
    ) {}

    public function createRequest(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            if (empty($request['labTestIds'])) {
                throw new BusinessException('At least one Lab Test must be selected');
            }

            $medRecord = $this->findMedicalRecordForUpdate($request['medRecordId']);
            $this->medicalRecordWorkflowService->validateCanCreateRequest($medRecord);
            $labRequest = new LabTestRequest([
                'med_record_id' => $medRecord->med_record_id,
                'request_code' => 'LTR-'.strtoupper(substr((string) Str::uuid(), 0, 8)),
                'note' => $request['note'] ?? null,
                'status' => LabTestRequestStatus::NOT_COLLECTED,
                'payment_status' => PaymentStatus::UNPAID,
            ]);
            $labRequest->setRelation('medRecord', $medRecord);
            $items = new Collection;
            $totalPrice = BigDecimal::zero();

            foreach ($request['labTestIds'] as $id) {
                // QUIRK-NEW: Java accepts an inactive catalog entry when it exists.
                $labTest = $this->labTestRepository->findById($id)
                    ?? throw new ResourceNotFoundException('Lab Test not found with id: '.$id);
                $price = BigDecimal::of($labTest->getAttribute('price') ?? '0');
                $item = new LabTestRequestItem(['lab_test_id' => $labTest->lab_test_id, 'snapshot_price' => (string) $price]);
                $item->setRelation('labTest', $labTest);
                $items->push($item);
                $totalPrice = $totalPrice->plus($price);
            }
            $labRequest->setAttribute('total_price', (string) $totalPrice);
            try {
                $this->labTestRequestRepository->save($labRequest);
            } catch (QueryException $exception) {
                $message = (string) ($exception->errorInfo[2] ?? '');
                // QUIRK-NEW: The live Oracle baseline routes an oversized unvalidated note to the generic 500 handler.
                if ((int) ($exception->errorInfo[1] ?? 0) === 1406 && str_contains($message, "'note'")) {
                    throw new RuntimeException($message, previous: $exception);
                }
                throw $exception;
            }
            $labRequest->items()->saveMany($items);
            $labRequest->setRelation('items', $items);
            $this->medicalRecordBillingService->syncBilling($medRecord->med_record_id);

            return LabTestRequestResponse::toResponse($labRequest);
        });
    }

    public function getRequestById(int $id): array
    {
        $request = $this->labTestRequestRepository->findById($id)
            ?? throw new ResourceNotFoundException('Lab Test Request not found with id: '.$id);

        return LabTestRequestResponse::toResponse($request);
    }

    public function getRequests(?int $medRecordId, ?LabTestRequestStatus $status, SpringPage $page): array
    {
        // QUIRK-NEW [QN-24]: The PAID filter applies only outside the medical record scope.
        return match (true) {
            $medRecordId !== null && $status !== null => $this->labTestRequestRepository->findByMedRecord_MedicalRecordIdAndStatus($medRecordId, $status, $page),
            $medRecordId !== null => $this->labTestRequestRepository->findPageByMedRecord_MedicalRecordId($medRecordId, $page),
            $status !== null => $this->labTestRequestRepository->findByStatusAndPaymentStatus($status, PaymentStatus::PAID, $page),
            default => $this->labTestRequestRepository->findByPaymentStatus(PaymentStatus::PAID, $page),
        };
    }

    public function getRequestsByMedRecord(int $medRecordId): array
    {
        // QUIRK-NEW: Java reads the scoped list without checking ownership or even existence of the medical record.
        return $this->labTestRequestRepository->findByMedRecord_MedicalRecordId($medRecordId)
            ->map(LabTestRequestResponse::toResponse(...))->all();
    }

    public function updateStatus(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $labRequest = $this->findLabTestRequestForUpdate($id);
            $medicalRecord = $this->findMedicalRecordForUpdate($labRequest->med_record_id);
            $currentStatus = $labRequest->getAttribute('status');
            $newStatus = LabTestRequestStatus::from($request['status']);

            $this->medicalRecordWorkflowService->validateCanUpdateRequest($medicalRecord);
            if ($currentStatus === LabTestRequestStatus::RESULT_AVAILABLE) {
                throw new BusinessException('Cannot update status of a '.$currentStatus->value.' request');
            }
            if ($newStatus !== LabTestRequestStatus::SAMPLE_COLLECTED) {
                throw new BusinessException('Lab test request status can only be updated to SAMPLE_COLLECTED manually');
            }
            $labRequest->setAttribute('status', $newStatus);
            $this->labTestRequestRepository->save($labRequest);
            $this->medicalRecordBillingService->syncBilling($medicalRecord->med_record_id);

            return LabTestRequestResponse::toResponse($labRequest);
        });
    }

    public function createResult(int $requestId, array $request): array
    {
        return DB::transaction(function () use ($requestId, $request): array {
            $labRequest = $this->findLabTestRequestForUpdate($requestId);
            $medicalRecord = $this->findMedicalRecordForUpdate($labRequest->med_record_id);
            $this->medicalRecordWorkflowService->validateCanUpdateRequest($medicalRecord);

            if ($this->labTestResultRepository->findByLabTestRequest_LabTestRequestId($requestId) !== null) {
                throw new DuplicateResourceException('Result already exists for this request');
            }
            if ($labRequest->getAttribute('status') !== LabTestRequestStatus::SAMPLE_COLLECTED) {
                throw new BusinessException('Sample must be collected before adding lab test result');
            }

            $result = new LabTestResult(['lab_test_request_id' => $requestId, 'result_data' => $request['resultData']]);
            $result->setRelation('labTestRequest', $labRequest);
            $labRequest->setAttribute('status', LabTestRequestStatus::RESULT_AVAILABLE);
            $this->labTestRequestRepository->save($labRequest);
            $this->labTestResultRepository->save($result);
            $this->medicalRecordWorkflowService->completeIfReady($medicalRecord->med_record_id);

            return LabTestResultResponse::toResponse($result);
        });
    }

    public function updateResult(int $resultId, array $request): array
    {
        return DB::transaction(function () use ($resultId, $request): array {
            $result = $this->labTestResultRepository->findById($resultId)
                ?? throw new ResourceNotFoundException('Lab Test Result not found with id: '.$resultId);
            $this->medicalRecordWorkflowService->validateCanUpdateRequest($result->labTestRequest->medRecord);
            $result->setAttribute('result_data', $request['resultData']);

            return LabTestResultResponse::toResponse($this->labTestResultRepository->save($result));
        });
    }

    public function getResultByRequestId(int $requestId): array
    {
        $result = $this->labTestResultRepository->findByLabTestRequest_LabTestRequestId($requestId)
            ?? throw new ResourceNotFoundException('Lab Test Result not found for request id: '.$requestId);

        return LabTestResultResponse::toResponse($result);
    }

    private function findLabTestRequestForUpdate(int $id): LabTestRequest
    {
        return $this->labTestRequestRepository->findByIdForUpdate($id)
            ?? throw new ResourceNotFoundException('Lab Test Request not found with id: '.$id);
    }

    private function findMedicalRecordForUpdate(int $id): MedicalRecord
    {
        return $this->medicalRecordRepository->findByIdForUpdate($id)
            ?? throw new ResourceNotFoundException('Medical Record not found with id: '.$id);
    }
}
