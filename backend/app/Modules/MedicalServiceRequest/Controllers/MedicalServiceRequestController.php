<?php

namespace App\Modules\MedicalServiceRequest\Controllers;

use App\Enums\MedicalServiceRequestStatus;
use App\Modules\MedicalServiceRequest\Requests\CreateMedicalServiceRequestRequest;
use App\Modules\MedicalServiceRequest\Requests\UpdateMedicalServiceRequestStatusRequest;
use App\Modules\MedicalServiceRequest\Requests\UpdateMedicalServiceResultRequest;
use App\Modules\MedicalServiceRequest\Services\MedicalServiceRequestService;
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

class MedicalServiceRequestController
{
    public function __construct(
        private MedicalServiceRequestService $service,
        private RoleMiddleware $roles,
    ) {}

    public function createRequest(CreateMedicalServiceRequestRequest $request): Response
    {
        // Spring resolves controller arguments before applying @PreAuthorize.
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->createRequest($body),
        )), 'DOCTOR');
    }

    public function getRequests(Request $request): Response
    {
        $medRecordId = SpringParameters::queryLong($request, 'medRecordId');
        $javaType = 'com.healthcare.backend.entity.enums.MedicalServiceRequestStatus';
        try {
            $status = SpringParameters::queryEnum($request, 'status', $javaType, array_column(MedicalServiceRequestStatus::cases(), 'value'));
        } catch (InvalidArgumentException $exception) {
            // Spring includes @RequestParam in the error for enum conversion.
            throw new InvalidArgumentException(str_replace(
                'to type ['.$javaType.']',
                'to type [@org.springframework.web.bind.annotation.RequestParam '.$javaType.']',
                $exception->getMessage(),
            ), previous: $exception);
        }

        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->getRequests($medRecordId, $status === null ? null : MedicalServiceRequestStatus::from($status), $page),
        )), 'ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT');
    }

    public function getRequestById(string $id, Request $request): Response
    {
        $id = SpringParameters::pathLong($id);

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->getRequestById($id),
        )), 'ADMIN', 'DOCTOR', 'TECHNICIAN', 'PATIENT');
    }

    public function updateStatus(string $id, Request $request): Response
    {
        $id = SpringParameters::pathLong($id);
        $body = app(UpdateMedicalServiceRequestStatusRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->updateStatus($id, $body),
        )), 'ADMIN', 'TECHNICIAN');
    }

    public function createResult(string $requestId, Request $request): Response
    {
        $id = SpringParameters::pathLong($requestId, 'requestId');
        $body = app(UpdateMedicalServiceResultRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->createResult($id, $body),
        )), 'ADMIN', 'TECHNICIAN');
    }

    public function getResults(string $requestId, Request $request): Response
    {
        $id = SpringParameters::pathLong($requestId, 'requestId');

        // QUIRK-NEW: The Java read endpoint excludes TECHNICIAN even though writes allow it.
        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->getResultByRequestId($id),
        )), 'ADMIN', 'DOCTOR', 'PATIENT');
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
            // QUIRK-NEW: Java stores the submitted bytes even without a matching database request.
            $bytes = $file->get();
            if ($bytes === false || ! Storage::disk('local')->put('service/service_'.$id.'.pdf', $bytes)) {
                throw new RuntimeException('Could not store the medical service report');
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
        $filename = 'service_'.$id.'.pdf';
        $path = Storage::disk('local')->path('service/'.$filename);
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
