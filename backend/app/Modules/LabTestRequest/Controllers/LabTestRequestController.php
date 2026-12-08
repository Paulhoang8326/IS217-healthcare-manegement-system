<?php

namespace App\Modules\LabTestRequest\Controllers;

use App\Enums\LabTestRequestStatus;
use App\Modules\LabTestRequest\Requests\CreateLabTestRequestRequest;
use App\Modules\LabTestRequest\Requests\CreateLabTestResultRequest;
use App\Modules\LabTestRequest\Requests\UpdateLabTestRequestStatusRequest;
use App\Modules\LabTestRequest\Services\LabTestRequestService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\ApiResponse;
use App\Shared\Support\SpringPage;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

class LabTestRequestController
{
    public function __construct(
        private LabTestRequestService $labTestRequestService,
        private RoleMiddleware $roles,
    ) {}

    public function createRequest(CreateLabTestRequestRequest $request): Response
    {
        // Spring resolves controller arguments before applying @PreAuthorize.
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->createRequest($body),
        )), 'DOCTOR');
    }

    public function getRequests(Request $request): Response
    {
        $medRecordId = SpringParameters::queryLong($request, 'medRecordId');
        $javaType = 'com.healthcare.backend.entity.enums.LabTestRequestStatus';
        try {
            $status = SpringParameters::queryEnum($request, 'status', $javaType,
                array_column(LabTestRequestStatus::cases(), 'value'));
        } catch (InvalidArgumentException $exception) {
            // The Java conversion error includes the handler parameter's @RequestParam annotation.
            throw new InvalidArgumentException(str_replace(
                'to type ['.$javaType.']',
                'to type [@org.springframework.web.bind.annotation.RequestParam '.$javaType.']',
                $exception->getMessage(),
            ), previous: $exception);
        }

        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->getRequests($medRecordId, $status === null ? null : LabTestRequestStatus::from($status), $page),
        )), 'ADMIN', 'DOCTOR', 'TECHNICIAN');
    }

    public function getRequestById(string $id, Request $request): Response
    {
        $id = SpringParameters::pathLong($id);

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->getRequestById($id),
        )), 'ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT');
    }

    public function updateStatus(string $id, Request $request): Response
    {
        $id = SpringParameters::pathLong($id);
        $body = app(UpdateLabTestRequestStatusRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->updateStatus($id, $body),
        )), 'TECHNICIAN', 'ADMIN');
    }

    public function getRequestsByMedRecord(string $medRecordId, Request $request): Response
    {
        $id = SpringParameters::pathLong($medRecordId, 'medRecordId');

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->getRequestsByMedRecord($id),
        )), 'ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT');
    }

    public function createResult(string $requestId, Request $request): Response
    {
        $id = SpringParameters::pathLong($requestId, 'requestId');
        $body = app(CreateLabTestResultRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->createResult($id, $body),
        )), 'TECHNICIAN');
    }

    public function getResults(string $requestId, Request $request): Response
    {
        $id = SpringParameters::pathLong($requestId, 'requestId');

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->getResultByRequestId($id),
        )), 'DOCTOR', 'TECHNICIAN', 'PATIENT');
    }

    public function uploadPdf(string $requestId, Request $request): Response
    {
        $id = SpringParameters::pathLong($requestId, 'requestId');
        $file = $request->file('file');
        if (! $file instanceof UploadedFile || ! $file->isValid()) {
            $isMultipart = str_starts_with(strtolower((string) $request->header('Content-Type')), 'multipart/');
            throw new RuntimeException($isMultipart ? "Required part 'file' is not present." : 'Current request is not a multipart request');
        }

        return $this->roles->handle($request, function () use ($file, $id): Response {
            // QUIRK-NEW: Java takes the bytes as submitted, even for a request ID with no database row.
            // Storage stays private and the path depends only on the parsed numeric ID.
            $bytes = $file->get();
            if ($bytes === false || ! Storage::disk('local')->put('lab/lab_'.$id.'.pdf', $bytes)) {
                throw new RuntimeException('Could not store the lab report');
            }

            return response()->json(ApiResponse::success('Upload PDF thành công'));
        }, 'ADMIN', 'TECHNICIAN');
    }

    public function downloadPdf(string $requestId, Request $request): Response
    {
        $id = SpringParameters::pathLong($requestId, 'requestId');

        return $this->roles->handle($request, fn () => $this->downloadStoredPdf($id), 'ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT');
    }

    private function downloadStoredPdf(int $id): Response
    {
        $filename = 'lab_'.$id.'.pdf';
        $path = Storage::disk('local')->path('lab/'.$filename);
        if (! is_file($path)) {
            return new class('', 404) extends Response
            {
                public function prepare(\Symfony\Component\HttpFoundation\Request $request): static
                {
                    parent::prepare($request);
                    $this->headers->remove('Content-Type');

                    return $this;
                }

                public function sendHeaders(?int $statusCode = null): static
                {
                    // PHP otherwise adds its own Content-Type to the empty Java-style 404.
                    ini_set('default_mimetype', '');

                    return parent::sendHeaders($statusCode);
                }
            };
        }

        return response()->file($path, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
