<?php

namespace App\Modules\Payment\Controllers;

use App\Enums\PaymentStatus;
use App\Modules\Payment\Requests\RecordMedicalRecordPaymentRequest;
use App\Modules\Payment\Requests\SepayWebhookRequest;
use App\Modules\Payment\Services\PaymentRecordService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\Sepay;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

class PaymentRecordController
{
    public function __construct(
        private PaymentRecordService $paymentRecordService,
        private RoleMiddleware $roles,
    ) {}

    public function paymentConfig(Request $request): Response
    {
        return $this->roles->handle($request, fn () => response()->json(Sepay::paymentConfig())
            ->header('Cache-Control', 'no-store'), 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT',
            'ROLE_RECEPTIONIST', 'ROLE_PATIENT', 'ROLE_PHARMACIST');
    }

    public function getAll(Request $request): Response
    {
        $javaType = 'com.healthcare.backend.entity.enums.PaymentStatus';
        try {
            $paymentStatus = SpringParameters::queryEnum($request, 'paymentStatus', $javaType,
                array_column(PaymentStatus::cases(), 'value'));
        } catch (InvalidArgumentException $exception) {
            // Spring includes the handler's @RequestParam annotation in enum conversion errors.
            throw new InvalidArgumentException(str_replace(
                'to type ['.$javaType.']',
                'to type [@org.springframework.web.bind.annotation.RequestParam '.$javaType.']',
                $exception->getMessage(),
            ), previous: $exception);
        }
        $appointmentId = SpringParameters::queryLong($request, 'appointmentId');
        $medicalRecordId = SpringParameters::queryLong($request, 'medicalRecordId');

        // Spring resolves controller arguments before applying @PreAuthorize.
        return $this->roles->handle($request, fn () => response()->json($this->paymentRecordService->getAll(
            $paymentStatus === null ? null : PaymentStatus::from($paymentStatus), $appointmentId, $medicalRecordId,
            $request->boolean('includeAppointmentStatus'),
        )), 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT');
    }

    public function getById(string $id, Request $request): Response
    {
        $paymentRecordId = SpringParameters::pathLong($id);

        return $this->roles->handle($request, fn () => response()->json(
            $this->paymentRecordService->getById($paymentRecordId),
        ), 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_RECEPTIONIST', 'ROLE_PATIENT');
    }

    public function recordMedicalRecordCashPayment(string $medicalRecordId, Request $request): Response
    {
        // Spring binds the path before validating the body and applying @PreAuthorize.
        $id = SpringParameters::pathLong($medicalRecordId, 'medicalRecordId');
        $body = app(RecordMedicalRecordPaymentRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(
            $this->paymentRecordService->recordMedicalRecordCashPayment($id, $body),
        ), 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_RECEPTIONIST');
    }

    public function handleMedicalRecordSepayWebhook(SepayWebhookRequest $request): JsonResponse
    {
        $payload = $request->validated();
        $secretKey = Sepay::resolveSecret($request->header('X-Secret-Key'), $request->header('Authorization'));
        $response = $this->paymentRecordService->confirmMedicalRecordPaymentFromSepayWebhook($payload, $secretKey);

        return response()->json([
            'success' => true,
            'medicalRecordId' => $response['medicalRecordId'] ?? 0,
            'requestCode' => $response['requestCode'],
        ]);
    }

    public function handlePrescriptionSepayWebhook(SepayWebhookRequest $request): JsonResponse
    {
        $payload = $request->validated();
        $secretKey = Sepay::resolveSecret($request->header('X-Secret-Key'), $request->header('Authorization'));
        $response = $this->paymentRecordService->confirmPrescriptionPaymentFromSepayWebhook($payload, $secretKey);

        return response()->json([
            'success' => true,
            'prescriptionId' => $response['prescriptionId'] ?? 0,
            'requestCode' => $response['requestCode'],
        ]);
    }

    public function recordPrescriptionCashPayment(string $prescriptionId, Request $request): Response
    {
        $id = SpringParameters::pathLong($prescriptionId, 'prescriptionId');

        return $this->roles->handle($request, fn () => response()->json(
            $this->paymentRecordService->recordPrescriptionCashPayment($id),
        ), 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT', 'ROLE_PHARMACIST');
    }
}
