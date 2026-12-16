<?php

namespace App\Modules\MedicalRecord\Controllers;

use App\Enums\MedicalRecordStatus;
use App\Modules\MedicalRecord\Requests\CreateMedicalRecordRequest;
use App\Modules\MedicalRecord\Requests\UpdateMedicalRecordRequest;
use App\Modules\MedicalRecord\Services\MedicalRecordService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class MedicalRecordController
{
    public function __construct(
        private MedicalRecordService $service,
        private RoleMiddleware $roles,
    ) {}

    public function createFromAppointment(string $appointmentId, CreateMedicalRecordRequest $request): JsonResponse
    {
        return response()->json($this->service->createFromAppointment(SpringParameters::pathLong($appointmentId, 'appointmentId'), $request->validated()), 201);
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($id)));
    }

    public function getAll(Request $request): JsonResponse
    {
        $patientId = SpringParameters::queryLong($request, 'patientId');
        $doctorId = SpringParameters::queryLong($request, 'doctorId');
        $status = SpringParameters::queryEnum($request, 'status', 'com.healthcare.backend.entity.enums.MedicalRecordStatus', array_column(MedicalRecordStatus::cases(), 'value'));

        return response()->json($this->service->getAll($patientId,
            $doctorId, $status === null ? null : MedicalRecordStatus::from($status), SpringParameters::queryDate($request, 'date')));
    }

    public function update(string $id, Request $request): Response
    {
        // Spring binds the path ID before resolving and validating the request body.
        $medicalRecordId = SpringParameters::pathLong($id);
        $body = app(UpdateMedicalRecordRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($medicalRecordId, $body)),
            'hasAuthority', 'ROLE_DOCTOR');
    }

    public function complete(string $id): JsonResponse
    {
        return response()->json($this->service->complete(SpringParameters::pathLong($id)));
    }

    public function lock(string $id): JsonResponse
    {
        return response()->json($this->service->lock(SpringParameters::pathLong($id)));
    }
}
