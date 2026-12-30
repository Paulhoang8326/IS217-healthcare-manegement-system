<?php

namespace App\Modules\Account\Controllers;

use App\Modules\Account\Requests\AccountRequest;
use App\Modules\Account\Requests\StaffAccountRequest;
use App\Modules\Account\Services\AccountService;
use App\Modules\Account\Services\StaffAccountService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters as Parameters;
use App\Shared\Support\SpringPage as Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AccountController
{
    public function __construct(private AccountService $accountService) {}

    public function getStaff(StaffAccountService $staff): JsonResponse
    {
        return response()->json($staff->getAll());
    }

    public function updateStaff(string $id, StaffAccountRequest $request, StaffAccountService $staff): JsonResponse
    {
        return response()->json($staff->update(Parameters::pathLong($id), $request->validated()));
    }

    public function getAll(Request $request): JsonResponse
    {
        return response()->json($this->accountService->getAll(Pagination::fromRequest($request)));
    }

    public function getById(string $id): JsonResponse
    {
        return response()->json($this->accountService->getById(Parameters::pathLong($id)));
    }

    public function create(AccountRequest $request): JsonResponse
    {
        return response()->json($this->accountService->create($request->validated()), 201);
    }

    public function update(string $id, AccountRequest $request): JsonResponse
    {
        return response()->json($this->accountService->update(Parameters::pathLong($id), $request->validated()));
    }

    public function delete(string $id): Response
    {
        $this->accountService->delete(Parameters::pathLong($id));

        return response()->noContent();
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->accountService->getMe(CurrentUser::fromRequest($request)->email));
    }
}
