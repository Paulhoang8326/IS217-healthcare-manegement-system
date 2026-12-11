<?php

namespace App\Modules\Pharmacy\Controllers;

use App\Modules\Pharmacy\Requests\PrescriptionRequest;
use App\Modules\Pharmacy\Services\PrescriptionService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;

class PrescriptionController
{
    public function __construct(private PrescriptionService $prescriptionService) {}

    public function getAllPrescriptions(): JsonResponse
    {
        return response()->json($this->prescriptionService->getAllPrescriptions());
    }

    public function getPrescriptionById(string $id): JsonResponse
    {
        return response()->json(
            $this->prescriptionService->getPrescriptionById(SpringParameters::pathLong($id, 'id'))
        );
    }

    public function getPrescriptionByMedicalRecordId(string $medicalRecordId): JsonResponse
    {
        return response()->json(
            $this->prescriptionService->getPrescriptionByMedicalRecordId(
                SpringParameters::pathLong($medicalRecordId, 'medicalRecordId')
            )
        );
    }

    public function createPrescription(PrescriptionRequest $request): JsonResponse
    {
        return response()->json(
            $this->prescriptionService->createPrescription($request->validated()),
            201,
        );
    }

    public function updatePrescription(string $id, PrescriptionRequest $request): JsonResponse
    {
        return response()->json(
            $this->prescriptionService->updatePrescription(
                SpringParameters::pathLong($id, 'id'),
                $request->validated(),
            )
        );
    }

    public function dispensePrescription(string $id): JsonResponse
    {
        return response()->json(
            $this->prescriptionService->dispensePrescription(SpringParameters::pathLong($id, 'id'))
        );
    }

    public function deactivatePrescription(string $id): JsonResponse
    {
        return response()->json(
            $this->prescriptionService->deactivatePrescription(SpringParameters::pathLong($id, 'id'))
        );
    }
}
