<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\AdministratorRequest;
use App\Modules\Staff\Services\AdministratorService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdministratorController
{
    public function __construct(
        private AdministratorService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAll(Request $request): Response
    {
        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->getAll($page)), 'ADMIN');
    }

    public function getById(Request $request, string $adminId): Response
    {
        $profileId = SpringParameters::pathLong($adminId, 'adminId');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($profileId)), 'ADMIN');
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(AdministratorRequest $request): Response
    {
        $email = CurrentUser::fromRequest($request)?->email;
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateMe($email, $body)), 'ADMIN');
    }

    public function create(AdministratorRequest $request): Response
    {
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->create($body), 201), 'ADMIN');
    }

    public function update(Request $request, string $adminId): Response
    {
        $profileId = SpringParameters::pathLong($adminId, 'adminId');
        $body = app(AdministratorRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($profileId, $body)), 'ADMIN');
    }

    public function delete(Request $request, string $adminId): Response
    {
        $profileId = SpringParameters::pathLong($adminId, 'adminId');

        return $this->roles->handle($request, function () use ($profileId): Response {
            $this->service->delete($profileId);

            return response()->noContent();
        }, 'ADMIN');
    }
}
