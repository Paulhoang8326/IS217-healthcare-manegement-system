<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\TechnicianRequest;
use App\Modules\Staff\Services\TechnicianService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class TechnicianController
{
    public function __construct(
        private TechnicianService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAllTechnicians(Request $request): Response
    {
        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->getAll($page)), 'ADMIN');
    }

    public function getTechnicianById(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($profileId)), 'ADMIN');
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(TechnicianRequest $request): Response
    {
        $email = CurrentUser::fromRequest($request)?->email;
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateMe($email, $body)), 'TECHNICIAN');
    }

    public function createTechnician(TechnicianRequest $request): Response
    {
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->create($body), 201), 'ADMIN');
    }

    public function updateTechnician(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');
        $body = app(TechnicianRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($profileId, $body)), 'ADMIN');
    }

    public function deleteTechnician(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, function () use ($profileId): Response {
            $this->service->delete($profileId);

            return response()->noContent();
        }, 'ADMIN');
    }
}
