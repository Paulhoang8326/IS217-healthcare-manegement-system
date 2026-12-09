<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\AccountantRequest;
use App\Modules\Staff\Services\AccountantService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AccountantController
{
    public function __construct(private AccountantService $service) {}

    public function getAllAccountants(Request $request): JsonResponse
    {
        return response()->json($this->service->getAll(SpringPage::fromRequest($request)));
    }

    public function getAccountantById(string $id): JsonResponse
    {
        return response()->json($this->service->getById(SpringParameters::pathLong($id, 'id')));
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(AccountantRequest $request): JsonResponse
    {
        return response()->json($this->service->updateMe(CurrentUser::fromRequest($request)?->email, $request->validated()));
    }

    public function updateAccountant(string $id, AccountantRequest $request): JsonResponse
    {
        return response()->json($this->service->update(SpringParameters::pathLong($id, 'id'), $request->validated()));
    }

    public function deleteAccountant(string $id): Response
    {
        $this->service->delete(SpringParameters::pathLong($id, 'id'));

        return response()->noContent();
    }
}
