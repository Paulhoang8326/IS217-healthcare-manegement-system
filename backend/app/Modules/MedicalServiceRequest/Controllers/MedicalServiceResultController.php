<?php

namespace App\Modules\MedicalServiceRequest\Controllers;

use App\Modules\MedicalServiceRequest\Requests\UpdateMedicalServiceResultRequest;
use App\Modules\MedicalServiceRequest\Services\MedicalServiceRequestService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\ApiResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class MedicalServiceResultController
{
    public function __construct(
        private MedicalServiceRequestService $service,
        private RoleMiddleware $roles,
    ) {}

    public function updateResult(string $id, Request $request): Response
    {
        $id = SpringParameters::pathLong($id);
        $body = app(UpdateMedicalServiceResultRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->service->updateResult($id, $body),
        )), 'ADMIN', 'TECHNICIAN');
    }
}
