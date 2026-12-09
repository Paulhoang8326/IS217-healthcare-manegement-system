<?php

namespace App\Modules\Scheduling\Controllers;

use App\Modules\Scheduling\Requests\CreateDoctorScheduleRequest;
use App\Modules\Scheduling\Requests\UpdateDoctorScheduleRequest;
use App\Modules\Scheduling\Services\DoctorScheduleService;
use App\Shared\Http\Middleware\RoleMiddleware;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DoctorScheduleController
{
    private const READ_ROLES = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT'];

    private const WRITE_ROLES = ['ADMIN', 'RECEPTIONIST'];

    public function __construct(
        private DoctorScheduleService $doctorScheduleService,
        private RoleMiddleware $roles,
    ) {}

    public function create(CreateDoctorScheduleRequest $request): Response
    {
        return $this->roles->handle($request, fn () => response()->json(
            $this->doctorScheduleService->create($request->validated()), 201,
        ), ...self::WRITE_ROLES);
    }

    public function importSchedules(Request $request): Response
    {
        if (! $request->hasFile('file')) {
            throw new \InvalidArgumentException("Required part 'file' is not present.");
        }

        return $this->roles->handle($request, fn () => response()->json(
            $this->doctorScheduleService->importSchedules($request->file('file')), 201,
        ), ...self::WRITE_ROLES);
    }

    public function getAll(Request $request): Response
    {
        $date = SpringParameters::queryDate($request, 'date', requestParam: true);
        $startDate = SpringParameters::queryDate($request, 'startDate', requestParam: true);
        $endDate = SpringParameters::queryDate($request, 'endDate', requestParam: true);
        $doctorId = SpringParameters::queryLong($request, 'doctorId');
        $roomId = SpringParameters::queryLong($request, 'roomId');

        return $this->roles->handle($request, fn () => response()->json(
            $this->doctorScheduleService->getAll($date, $startDate, $endDate, $doctorId, $roomId),
        ), ...self::READ_ROLES);
    }

    public function getById(Request $request, string $id): Response
    {
        $scheduleId = SpringParameters::pathLong($id);

        return $this->roles->handle($request, fn () => response()->json(
            $this->doctorScheduleService->getById($scheduleId),
        ), ...self::READ_ROLES);
    }

    public function update(Request $request, string $id): Response
    {
        $scheduleId = SpringParameters::pathLong($id);
        $body = app(UpdateDoctorScheduleRequest::class)->validated();

        return $this->roles->handle($request, fn () => response()->json(
            $this->doctorScheduleService->update($scheduleId, $body),
        ), ...self::WRITE_ROLES);
    }

    public function delete(Request $request, string $id): Response
    {
        $scheduleId = SpringParameters::pathLong($id);

        return $this->roles->handle($request, function () use ($scheduleId): Response {
            $this->doctorScheduleService->delete($scheduleId);

            return response()->noContent();
        }, ...self::WRITE_ROLES);
    }
}
