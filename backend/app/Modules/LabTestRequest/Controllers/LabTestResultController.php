<?php

namespace App\Modules\LabTestRequest\Controllers;

use App\Modules\LabTestRequest\Requests\UpdateLabTestResultRequest;
use App\Modules\LabTestRequest\Services\LabTestRequestService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\ApiResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class LabTestResultController
{
    public function __construct(
        private LabTestRequestService $labTestRequestService,
        private RoleMiddleware $roles,
    ) {}

    public function updateResult(string $id, Request $request): Response
    {
        $id = SpringParameters::pathLong($id);
        $body = app(UpdateLabTestResultRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(ApiResponse::success(
            $this->labTestRequestService->updateResult($id, $body),
        )), 'TECHNICIAN');
    }
}
