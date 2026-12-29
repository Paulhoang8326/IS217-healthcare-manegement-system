<?php

namespace App\Modules\Appointment\Controllers;

use App\Enums\AppointmentStatus;
use App\Modules\Appointment\Requests\ConfirmManualPaymentRequest;
use App\Modules\Appointment\Requests\CreateAppointmentRequest;
use App\Modules\Appointment\Requests\CreateWalkInAppointmentRequest;
use App\Modules\Appointment\Requests\SepayWebhookRequest;
use App\Modules\Appointment\Services\AppointmentService;
use App\Modules\Payment\Services\PaymentRecordService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\Sepay;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AppointmentController
{
    public function __construct(
        private AppointmentService $appointmentService,
        private RoleMiddleware $roles,
    ) {}

    public function create(CreateAppointmentRequest $request): JsonResponse
    {
        return response()->json($this->appointmentService->create($request->validated()), 201);
    }

    public function createWalkInPaidAppointment(CreateWalkInAppointmentRequest $request): Response
    {
        return $this->roles->handle($request, fn () => response()->json(
            $this->appointmentService->createWalkInPaidAppointment($request->validated()), 201,
        ), 'RECEPTIONIST');
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->appointmentService->getById(SpringParameters::pathLong($id)));
    }

    public function getAll(Request $request): JsonResponse
    {
        return response()->json($this->appointmentService->getAll(
            SpringParameters::queryLong($request, 'patientId'), SpringParameters::queryLong($request, 'doctorId'),
            SpringParameters::queryLong($request, 'doctorScheduleId'),
            SpringParameters::queryEnum($request, 'status', 'com.healthcare.backend.entity.enums.AppointmentStatus', array_column(AppointmentStatus::cases(), 'value')),
        ));
    }

    public function checkIn(string $id): JsonResponse
    {
        return response()->json($this->appointmentService->checkIn(SpringParameters::pathLong($id)));
    }

    public function start(string $id): JsonResponse
    {
        return response()->json($this->appointmentService->start(SpringParameters::pathLong($id)));
    }

    public function cancel(string $id): JsonResponse
    {
        return response()->json($this->appointmentService->cancel(SpringParameters::pathLong($id)));
    }

    public function confirmManualPayment(Request $request, string $id): Response
    {
        $appointmentId = SpringParameters::pathLong($id);
        $body = app(ConfirmManualPaymentRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(
            $this->appointmentService->confirmManualPayment($appointmentId, $body),
        ), 'RECEPTIONIST');
    }

    public function handleSepayWebhook(SepayWebhookRequest $request): JsonResponse
    {
        $payload = $request->validated();
        $secret = Sepay::resolveSecret($request->header('X-Secret-Key'), $request->header('Authorization'));
        $liveReference = null;
        if (config('sepay.mode') === 'live') {
            Sepay::validateSepaySecret($secret);
            Sepay::validateIncomingTransfer($payload);
            $liveReference = Sepay::liveReference($payload);
        }
        $code = $liveReference ?? $this->resolveWebhookCode($payload);
        if ($code !== null && (str_starts_with($code, 'MR-') || str_starts_with($code, 'PR-'))) {
            $service = app(PaymentRecordService::class);
            if (str_starts_with($code, 'MR-')) {
                $response = $service->confirmMedicalRecordPaymentFromSepayWebhook($payload, $secret, $liveReference);

                return response()->json(['success' => true, 'medicalRecordId' => $response['medicalRecordId'] ?? 0, 'requestCode' => $response['requestCode']]);
            }
            $response = $service->confirmPrescriptionPaymentFromSepayWebhook($payload, $secret, $liveReference);

            return response()->json(['success' => true, 'prescriptionId' => $response['prescriptionId'] ?? 0, 'requestCode' => $response['requestCode']]);
        }
        $response = $this->appointmentService->confirmPaymentFromSepayWebhook($payload, $secret, $liveReference);

        $ack = ['success' => true, 'appointmentId' => $response['appointmentId'], 'appointmentCode' => $response['appointmentCode']];
        if ($response['paymentProcessingStatus'] !== 'APPLIED') {
            $ack['paymentTransactionId'] = $response['paymentTransactionId'];
            $ack['paymentProcessingStatus'] = $response['paymentProcessingStatus'];
        }

        return response()->json($ack);
    }

    private function resolveWebhookCode(array $request): ?string
    {
        foreach (['content', 'description', 'code'] as $field) {
            if (! Sepay::isBlank($request[$field])) {
                $text = mb_strtoupper($request[$field]);
                foreach (['/MR-[0-9]+/', '/PR-[0-9]+/', '/APT-[A-Z0-9]+/', '/DK[0-9]+/'] as $pattern) {
                    if (preg_match($pattern, $text, $match)) {
                        return $match[0];
                    }
                }
                if ($field === 'code') {
                    return Sepay::trim($text);
                }
            }
        }

        return null;
    }
}
