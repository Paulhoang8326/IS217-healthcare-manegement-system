<?php

namespace App\Modules\BookingAssistant\Controllers;

use App\Enums\ShiftType;
use App\Modules\BookingAssistant\Services\BookingCalendar;
use App\Modules\BookingAssistant\Services\ScheduleSearchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ScheduleSearchController
{
    public function context(): JsonResponse
    {
        return response()->json([
            'today' => BookingCalendar::now()->toDateString(),
            'bookingTimezone' => BookingCalendar::TIMEZONE,
            'timezone' => config('app.timezone'),
        ]);
    }

    public function specialties(ScheduleSearchService $service): JsonResponse
    {
        return response()->json(array_values($service->activeSpecialties()));
    }

    public function search(Request $request, ScheduleSearchService $service): JsonResponse
    {
        $name = ['sometimes', 'required', 'string', 'max:150', 'regex:/[\p{L}\p{N}]/u'];
        $filters = $request->validate([
            'startDate' => ['required', 'string', 'max:20'],
            'endDate' => ['sometimes', 'required', 'string', 'max:20'],
            'shift' => ['sometimes', 'required', Rule::enum(ShiftType::class)],
            'branch' => $name,
            'doctor' => $name,
            'specialty' => ['sometimes', 'required', 'string', 'max:200'],
            'specialtyId' => ['sometimes', 'required', 'integer', 'min:1'],
        ]);

        return response()->json($service->search($filters));
    }
}
