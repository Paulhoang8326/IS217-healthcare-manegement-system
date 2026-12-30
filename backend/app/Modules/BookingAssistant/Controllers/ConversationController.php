<?php

namespace App\Modules\BookingAssistant\Controllers;

use App\Enums\ShiftType;
use App\Modules\BookingAssistant\Services\BookingService;
use App\Modules\BookingAssistant\Services\ConversationService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Exceptions\AccessDeniedException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ConversationController
{
    public function __construct(private ConversationService $service) {}

    private function owner(Request $request): int
    {
        return CurrentUser::fromRequest($request)->accountId ?? throw new AccessDeniedException;
    }

    private function json(array $data): JsonResponse
    {
        return response()->json($data)->header('Cache-Control', 'private, no-store');
    }

    public function active(Request $request): JsonResponse
    {
        $request->validate(['resume' => ['sometimes', 'boolean']]);

        return $this->json(['session' => $this->service->recent($this->owner($request), null, $request->boolean('resume', true))]);
    }

    public function history(Request $request): JsonResponse
    {
        $request->validate(['page' => ['sometimes', 'integer', 'min:0', 'max:1000000']]);

        return $this->json($this->service->history($this->owner($request), $request->integer('page')));
    }

    public function start(Request $request): JsonResponse
    {
        $input = $request->validate(['requestId' => ['sometimes', 'required', 'uuid']]);

        return $this->json($this->service->start($this->owner($request), strtolower($input['requestId'] ?? (string) Str::uuid())));
    }

    public function close(Request $request, string $conversationId): JsonResponse
    {
        $input = $request->validate(['expectedVersion' => ['required', 'integer', 'min:0']]);

        return $this->json($this->service->close($this->owner($request), strtolower($conversationId), (int) $input['expectedVersion']));
    }

    public function recent(Request $request, string $conversationId): JsonResponse
    {
        $input = $request->validate(['resume' => ['sometimes', 'boolean'], 'beforeVersion' => ['sometimes', 'integer', 'min:1']]);

        return $this->json($this->service->recent($this->owner($request), strtolower($conversationId),
            $request->boolean('resume', true), isset($input['beforeVersion']) ? (int) $input['beforeVersion'] : null));
    }

    public function find(Request $request, string $messageId): JsonResponse
    {
        return $this->json(['turn' => $this->service->find($this->owner($request), strtolower($messageId))]);
    }

    public function booking(Request $request, string $conversationId, BookingService $booking): JsonResponse
    {
        $input = $request->validate([
            'messageId' => ['required', 'uuid'],
            'expectedVersion' => ['required', 'integer', 'min:0', 'max:2147483646'],
            'message' => ['required', 'string', 'max:4000', 'regex:/\S/u'],
            'action' => ['required', 'in:SELECT,REPLY,CONFIRM,CLOSE,RETRY'],
            'selection' => ['required_if:action,SELECT', 'prohibited_unless:action,SELECT', 'integer', 'min:1', 'max:5'],
            'useReportedSymptoms' => ['sometimes', 'boolean:strict', 'prohibited_unless:action,SELECT'],
            'patientId' => ['prohibited'],
            'feeId' => ['prohibited'],
            'doctorScheduleId' => ['prohibited'],
            'response' => ['prohibited'],
        ]);
        $input['conversationId'] = strtolower($conversationId);
        $input['messageId'] = strtolower($input['messageId']);
        $input['expectedVersion'] = (int) $input['expectedVersion'];
        $accountId = $this->owner($request);

        return $this->json($this->service->append($accountId, $input,
            fn (array $last) => $booking->reply($accountId, $last, $input)));
    }

    public function append(Request $request): JsonResponse
    {
        $name = ['nullable', 'string', 'max:150', 'regex:/[\p{L}\p{N}]/u'];
        $emergency = $request->input('response.emergency') === true;
        $input = $request->validate([
            'conversationId' => ['sometimes', 'required', 'uuid'],
            'expectedVersion' => ['required', 'integer', $request->has('conversationId') ? 'min:0' : 'in:0', 'max:2147483646'],
            'replaces' => ['sometimes', 'nullable', 'prohibits:conversationId', 'array:conversationId,version'],
            'replaces.conversationId' => ['required_with:replaces', 'uuid'],
            'replaces.version' => ['required_with:replaces', 'integer', 'min:0'],
            'messageId' => ['required', 'uuid'],
            'message' => ['required', 'string', $emergency ? 'max:4000' : 'max:2000'],
            'response' => ['required', 'array:message,status,filters,branches,schedules,specialties,emergency,symptomGroups,retryRecommendation,awaitingSymptoms'],
            'response.awaitingSymptoms' => ['sometimes', 'boolean:strict', 'prohibited_unless:response.status,CLARIFY'],
            'response.symptomGroups' => ['sometimes', 'array', 'list', 'min:1', 'max:3'],
            'response.symptomGroups.*' => ['required', 'string', 'max:300'],
            'response.retryRecommendation' => ['sometimes', 'boolean:strict', 'prohibited_unless:response.status,CLARIFY'],
            'response.emergency' => ['sometimes', 'boolean:strict', 'prohibited_unless:response.status,CLARIFY'],
            'response.message' => ['required', 'string', 'max:2000'],
            'response.status' => ['required', 'in:CLARIFY,FOUND,EMPTY,UNKNOWN_BRANCH,AMBIGUOUS_BRANCH'],
            'response.filters' => ['sometimes', 'required', 'array:startDate,endDate,branch,specialty,doctor,shift,specialtyId'],
            'response.filters.startDate' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'response.filters.specialtyId' => ['sometimes', 'required', 'integer', 'min:1'],
            'response.filters.endDate' => ['nullable', 'date_format:Y-m-d'],
            'response.filters.branch' => $name,
            'response.filters.specialty' => ['nullable', 'string', 'max:200'],
            'response.filters.doctor' => $name,
            'response.filters.shift' => ['nullable', Rule::enum(ShiftType::class)],
            'response.specialties' => ['sometimes', 'array', 'list'],
            'response.specialties.*' => ['array:specialtyId,specialtyName'],
            'response.specialties.*.specialtyId' => ['required', 'integer', 'min:1'],
            'response.specialties.*.specialtyName' => ['required', 'string', 'max:200'],
            'response.branches' => ['present', 'array', 'list', 'max:200'],
            'response.branches.*' => ['string', 'max:255'],
            'response.schedules' => ['present', 'array', 'list', 'max:5'],
            'response.schedules.*' => ['array:doctorScheduleId,doctorName,specialtyName,branchName,roomCode,scheduleDate,shift,shiftStartTime,shiftEndTime,availableSlots'],
            'response.schedules.*.doctorScheduleId' => ['required', 'integer', 'min:1'],
            'response.schedules.*.doctorName' => ['required', 'string', 'max:255'],
            'response.schedules.*.specialtyName' => ['present', 'nullable', 'string', 'max:255'],
            'response.schedules.*.branchName' => ['present', 'nullable', 'string', 'max:255'],
            'response.schedules.*.roomCode' => ['present', 'nullable', 'string', 'max:255'],
            'response.schedules.*.scheduleDate' => ['required', 'date_format:Y-m-d'],
            'response.schedules.*.shift' => ['required', Rule::enum(ShiftType::class)],
            'response.schedules.*.shiftStartTime' => ['required', 'string', 'max:16'],
            'response.schedules.*.shiftEndTime' => ['required', 'string', 'max:16'],
            'response.schedules.*.availableSlots' => ['required', 'integer', 'min:1'],
        ]);
        $input['expectedVersion'] = (int) $input['expectedVersion'];
        $input['messageId'] = strtolower($input['messageId']);
        if (isset($input['conversationId'])) {
            $input['conversationId'] = strtolower($input['conversationId']);
        }

        if (isset($input['response']['filters']['specialtyId'])) {
            $input['response']['filters']['specialtyId'] = (int) $input['response']['filters']['specialtyId'];
        }
        foreach ($input['response']['specialties'] ?? [] as $index => $specialty) {
            $input['response']['specialties'][$index]['specialtyId'] = (int) $specialty['specialtyId'];
        }

        foreach ($input['response']['schedules'] as $index => $schedule) {
            foreach (['doctorScheduleId', 'availableSlots'] as $key) {
                $input['response']['schedules'][$index][$key] = (int) $schedule[$key];
            }
        }

        return $this->json($this->service->append($this->owner($request), $input));
    }
}
