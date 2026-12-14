<?php

namespace App\Modules\Patient\Controllers;

use App\Modules\Patient\Requests\PatientInsuranceRequest;
use App\Modules\Patient\Resources\PatientInsuranceResponse;
use App\Modules\Patient\Services\PatientInsuranceService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class PatientInsuranceController
{
    public function __construct(private PatientInsuranceService $patientInsuranceService) {}

    public function create(PatientInsuranceRequest $request): JsonResponse
    {
        return response()->json([], 201)->setJson(PatientInsuranceResponse::toJson(
            $this->patientInsuranceService->create($request->validated())
        ));
    }

    public function update(string $id, PatientInsuranceRequest $request): JsonResponse
    {
        return response()->json()->setJson(PatientInsuranceResponse::toJson(
            $this->patientInsuranceService->update(SpringParameters::pathLong($id), $request->validated())
        ));
    }

    public function delete(string $id): Response
    {
        $this->patientInsuranceService->delete(SpringParameters::pathLong($id));

        return response()->noContent();
    }

    public function getByPatientId(string $patientId): JsonResponse
    {
        return response()->json()->setJson(PatientInsuranceResponse::toJson($this->patientInsuranceService->getByPatientId(
            SpringParameters::pathLong($patientId, 'patientId')
        )));
    }
}
