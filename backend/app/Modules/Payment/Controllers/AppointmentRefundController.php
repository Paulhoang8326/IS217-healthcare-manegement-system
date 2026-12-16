<?php

namespace App\Modules\Payment\Controllers;

use App\Modules\Payment\Requests\RequestAppointmentRefundRequest;
use App\Modules\Payment\Services\AppointmentRefundService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AppointmentRefundController
{
    public function __construct(private AppointmentRefundService $service, private RoleMiddleware $roles) {}

    public function requestRefund(string $transactionId, Request $request): Response
    {
        $id = SpringParameters::pathLong($transactionId, 'transactionId');
        $body = app(RequestAppointmentRefundRequest::class)->validated();

        return $this->roles->handle($request, function () use ($id, $body, $request) {
            $result = $this->service->requestRefund($id, CurrentUser::fromRequest($request)?->accountId, $body['note']);

            return response()->json($result, $result['processingStatus'] === 'REFUNDED' ? 200 : 202);
        }, 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT');
    }

    public function getRefund(string $transactionId, Request $request): Response
    {
        $id = SpringParameters::pathLong($transactionId, 'transactionId');

        return $this->roles->handle($request, fn () => response()->json($this->service->getRefund($id)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT');
    }
}
