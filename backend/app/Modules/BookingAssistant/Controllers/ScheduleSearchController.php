<?php

namespace App\Modules\BookingAssistant\Controllers;

use App\Enums\ShiftType;
use App\Modules\BookingAssistant\Services\BookingCalendar;
use App\Modules\BookingAssistant\Services\ScheduleSearchService;
use App\Modules\Catalog\Services\SpecialtyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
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

    public function specialties(SpecialtyService $specialties): JsonResponse
    {
        $choices = [];
        foreach ($specialties->getAll() as $specialty) {
            if ($specialty['active']) {
                $choices[] = Arr::only($specialty, ['specialtyId', 'specialtyName']);
            }
        }

        return response()->json($choices);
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
