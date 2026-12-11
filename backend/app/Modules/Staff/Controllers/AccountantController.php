<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\AccountantRequest;
use App\Modules\Staff\Services\AccountantService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AccountantController
{
    public function __construct(
        private AccountantService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAllAccountants(Request $request): Response
    {
        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->getAll($page)), 'ADMIN');
    }

    public function getAccountantById(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($profileId)), 'ADMIN');
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(AccountantRequest $request): Response
    {
        $email = CurrentUser::fromRequest($request)?->email;
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateMe($email, $body)), 'ACCOUNTANT');
    }

    public function updateAccountant(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');
        $body = app(AccountantRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($profileId, $body)), 'ADMIN');
    }

    public function deleteAccountant(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, function () use ($profileId): Response {
            $this->service->delete($profileId);

            return response()->noContent();
        }, 'ADMIN');
    }
}
