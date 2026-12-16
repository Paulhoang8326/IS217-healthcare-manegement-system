<?php

namespace App\Modules\Rbac\Controllers;

use App\Modules\Rbac\Requests\AccountPermissionRequest;
use App\Modules\Rbac\Services\AccountPermissionService;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class AccountPermissionController
{
    public function __construct(private AccountPermissionService $accountPermissionService) {}

    public function assign(AccountPermissionRequest $request): JsonResponse
    {
        return response()->json($this->accountPermissionService->assign($request->validated()), 201);
    }

    public function revoke(AccountPermissionRequest $request): Response
    {
        $this->accountPermissionService->revoke($request->validated());

        return response()->noContent();
    }

    public function getByAccountId(string $accountId): JsonResponse
    {
        return response()->json($this->accountPermissionService->getByAccountId(SpringParameters::pathLong($accountId, 'accountId')));
    }
}
