<?php

namespace App\Modules\Report\Controllers;

use App\Modules\Report\Requests\RevenueReportQuery;
use App\Modules\Report\Resources\RevenueReportResponse;
use App\Modules\Report\Services\RevenueReportService;
use App\Shared\Http\Middleware\RoleMiddleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class RevenueReportController
{
    public function __construct(
        private RevenueReportService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getRevenueReport(Request $request): Response
    {
        $query = RevenueReportQuery::fromRequest($request);

        return $this->roles->handle($request, function () use ($query): JsonResponse {
            $report = $this->service->getRevenueReport(
                $query->fromDate,
                $query->toDate,
                $query->gateway,
                $query->ownerType,
            );

            return JsonResponse::fromJsonString(RevenueReportResponse::toJson($report));
        }, 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_ACCOUNTANT');
    }
}
