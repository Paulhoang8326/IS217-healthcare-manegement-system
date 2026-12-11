<?php

namespace App\Modules\Staff\Controllers;

use App\Modules\Staff\Requests\ReceptionistRequest;
use App\Modules\Staff\Services\ReceptionistService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ReceptionistController
{
    public function __construct(
        private ReceptionistService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAllReceptionists(Request $request): Response
    {
        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->getAll($page)), 'ADMIN');
    }

    public function getReceptionistById(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($profileId)), 'ADMIN');
    }

    public function getMe(Request $request): JsonResponse
    {
        return response()->json($this->service->getMe(CurrentUser::fromRequest($request)?->email));
    }

    public function updateMe(ReceptionistRequest $request): Response
    {
        $email = CurrentUser::fromRequest($request)?->email;
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateMe($email, $body)), 'RECEPTIONIST');
    }

    public function createReceptionist(ReceptionistRequest $request): Response
    {
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->create($body), 201), 'ADMIN');
    }

    public function updateReceptionist(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');
        $body = app(ReceptionistRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($profileId, $body)), 'ADMIN');
    }

    public function deleteReceptionist(Request $request, string $id): Response
    {
        $profileId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, function () use ($profileId): Response {
            $this->service->delete($profileId);

            return response()->noContent();
        }, 'ADMIN');
    }
}
