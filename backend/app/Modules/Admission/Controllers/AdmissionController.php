<?php

namespace App\Modules\Admission\Controllers;

use App\Modules\Admission\Requests\AdmissionRecordRequest;
use App\Modules\Admission\Requests\AdmissionRequestRequest;
use App\Modules\Admission\Requests\AdmissionStatusUpdateRequest;
use App\Modules\Admission\Services\AdmissionService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdmissionController
{
    public function __construct(
        private AdmissionService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAll(Request $request): Response
    {
        return $this->roles->handle($request, fn () => response()->json($this->service->getAll()),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_RECEPTIONIST');
    }

    public function getById(string $id, Request $request): Response
    {
        // Spring resolves path and body arguments before method authorization.
        $admissionId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($admissionId)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_DOCTOR', 'ROLE_RECEPTIONIST');
    }

    public function getByPatientId(string $patientId, Request $request): Response
    {
        $id = SpringParameters::pathLong($patientId, 'patientId');

        return $this->roles->handle($request, fn () => response()->json($this->service->getByPatientId($id)),
            'hasAnyAuthority', 'ROLE_DOCTOR', 'ROLE_PATIENT');
    }

    public function create(AdmissionRequestRequest $request): Response
    {
        return $this->roles->handle($request, fn () => response()->json($this->service->create($request->validated()), 201),
            'hasAuthority', 'ROLE_DOCTOR');
    }

    public function updateStatus(string $id, Request $request): Response
    {
        $admissionId = SpringParameters::pathLong($id, 'id');
        $body = app(AdmissionStatusUpdateRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateStatus($admissionId, $body)),
            'hasAnyAuthority', 'ROLE_DOCTOR', 'ROLE_RECEPTIONIST');
    }

    public function getRecords(string $admissionId, Request $request): Response
    {
        $id = SpringParameters::pathLong($admissionId, 'admissionId');

        // QUIRK-02: Java declares ROLE_NURSE even though the normal role seed omits it.
        return $this->roles->handle($request, fn () => response()->json($this->service->getRecords($id)),
            'hasAnyAuthority', 'ROLE_DOCTOR', 'ROLE_NURSE');
    }

    public function createRecord(string $admissionId, Request $request): Response
    {
        $id = SpringParameters::pathLong($admissionId, 'admissionId');
        $body = app(AdmissionRecordRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->createRecord($id, $body), 201),
            'hasAnyAuthority', 'ROLE_DOCTOR', 'ROLE_NURSE');
    }

    public function updateRecord(string $id, Request $request): Response
    {
        $recordId = SpringParameters::pathLong($id, 'id');
        $body = app(AdmissionRecordRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateRecord($recordId, $body)),
            'hasAnyAuthority', 'ROLE_DOCTOR', 'ROLE_NURSE');
    }
}
