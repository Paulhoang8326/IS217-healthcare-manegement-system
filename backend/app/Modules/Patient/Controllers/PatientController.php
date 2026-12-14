<?php

namespace App\Modules\Patient\Controllers;

use App\Modules\Patient\Requests\PatientRequest;
use App\Modules\Patient\Services\PatientService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use App\Shared\Support\SpringPage;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

class PatientController
{
    public function __construct(
        private PatientService $service,
        private RoleMiddleware $roles,
    ) {}

    public function getAll(Request $request): Response
    {
        $page = SpringPage::fromRequest($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->getAll($page)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    public function getById(Request $request, string $id): Response
    {
        $patientId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, fn () => response()->json($this->service->getById($patientId)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST', 'ROLE_DOCTOR', 'ROLE_PHARMACIST', 'ROLE_TECHNICIAN');
    }

    public function getMe(Request $request): Response
    {
        $email = CurrentUser::fromRequest($request)?->email;

        return $this->roles->handle($request, fn () => response()->json($this->service->getMe($email)),
            'hasAuthority', 'ROLE_PATIENT');
    }

    public function updateMe(PatientRequest $request): Response
    {
        $email = CurrentUser::fromRequest($request)?->email;
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->updateMe($email, $body)),
            'hasAuthority', 'ROLE_PATIENT');
    }

    public function create(PatientRequest $request): Response
    {
        $body = $request->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->create($body), 201),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    public function update(Request $request, string $id): Response
    {
        $patientId = SpringParameters::pathLong($id, 'id');
        $body = app(PatientRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json($this->service->update($patientId, $body)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    public function delete(Request $request, string $id): Response
    {
        $patientId = SpringParameters::pathLong($id, 'id');

        return $this->roles->handle($request, function () use ($patientId): Response {
            $this->service->delete($patientId);

            return response()->noContent();
        }, 'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    public function search(Request $request): Response
    {
        $query = $this->requiredQuery($request);

        return $this->roles->handle($request, fn () => response()->json($this->service->search($query)),
            'hasAnyAuthority', 'ROLE_ADMIN', 'ROLE_RECEPTIONIST');
    }

    private function requiredQuery(Request $request): string
    {
        // Resolve @RequestParam String before method security; retain empty and repeated values.
        $parameters = [];
        foreach (explode('&', (string) $request->server->get('QUERY_STRING', '')) as $pair) {
            [$key, $value] = array_pad(explode('=', $pair, 2), 2, '');
            $parameters[urldecode($key)][] = urldecode($value);
        }
        $values = $parameters['query'] ?? $parameters['query[]'] ?? [];
        if ($values === []) {
            throw new InvalidArgumentException("Required request parameter 'query' for method parameter type String is not present");
        }

        return implode(',', $values);
    }
}
