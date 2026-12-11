<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\DoctorRequest;
use App\Modules\Staff\Services\DoctorService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DoctorController
{
    public function __construct(
        private DoctorService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAll(Request $request): Response
    {
        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->getAll($page)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    public function getById(Request $request, string $doctorId): Response
    {
        $profileId = SpringParameters::pathLong($doctorId, 'doctorId');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($profileId)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    public function getMe(Request $request): JsonResponse
    {
        $userPrincipal = CurrentUser::fromRequest($request);

        return response()->json($this->service->getMe($userPrincipal?->email));
    }

    public function updateMe(DoctorRequest $request): Response
    {
        $userPrincipal = CurrentUser::fromRequest($request);
        $email = $userPrincipal?->email;
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateMe($email, $body)),
            'hasAuthority', 'ROLE_DOCTOR');
    }

    public function create(DoctorRequest $request): Response
    {
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->create($body), 201),
            'hasAuthority', 'ROLE_ADMIN');
    }

    public function update(Request $request, string $doctorId): Response
    {
        $profileId = SpringParameters::pathLong($doctorId, 'doctorId');
        $body = app(DoctorRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($profileId, $body)),
            'hasAuthority', 'ROLE_ADMIN');
    }

    public function delete(Request $request, string $doctorId): Response
    {
        $profileId = SpringParameters::pathLong($doctorId, 'doctorId');

        return $this->roles->handle($request, function () use ($profileId): Response {
            $this->service->delete($profileId);

            return response()->noContent();
        }, 'hasAuthority', 'ROLE_ADMIN');
    }
}
