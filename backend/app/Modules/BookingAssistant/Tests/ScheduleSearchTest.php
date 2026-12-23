<?php

namespace App\Modules\BookingAssistant\Tests;

use App\Models\Branch;
use App\Models\Specialty;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Tests\Shared\PersonOneModuleTestCase;

class ScheduleSearchTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private function search(array $params): TestResponse
    {
        return $this->getJson('/api/booking-assistant/schedules?'.http_build_query($params), $this->auth('PATIENT'));
    }

    public function test_context_and_schedule_search_require_authorization(): void
    {
        foreach (['context', 'schedules'] as $path) {
            $this->getJson('/api/booking-assistant/'.$path)->assertUnauthorized();
            $this->getJson('/api/booking-assistant/'.$path, $this->auth('TECHNICIAN'))->assertForbidden();
        }
        $this->getJson('/api/booking-assistant/context', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('today', '2026-11-17')->assertJsonPath('timezone', config('app.timezone'));
    }

    public function test_booking_calendar_rolls_over_at_vietnam_midnight(): void
    {
        $this->travelTo(Carbon::parse('2026-11-17 16:59:59', 'UTC'));
        $this->getJson('/api/booking-assistant/context', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('today', '2026-11-17')
            ->assertJsonPath('bookingTimezone', 'Asia/Ho_Chi_Minh');
        $this->travel(1)->second();
        $this->getJson('/api/booking-assistant/context', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('today', '2026-11-18');
        $this->assertSame('2026-11-17', now('UTC')->toDateString());

        foreach (['TODAY' => '2026-11-18', 'TOMORROW' => '2026-11-19', 'DAY_AFTER_TOMORROW' => '2026-11-20'] as $day => $date) {
            $this->schedule(['schedule_date' => $date]);
            $this->search(['startDate' => $day, 'endDate' => $date])
                ->assertOk()->assertJsonCount(1, 'schedules')->assertJsonPath('schedules.0.scheduleDate', $date);
            $this->search(['startDate' => $date, 'endDate' => $day])
                ->assertOk()->assertJsonCount(1, 'schedules')->assertJsonPath('schedules.0.scheduleDate', $date);
        }
        $this->search(['startDate' => '2026-11-17'])->assertStatus(400);
    }

    public function test_search_closes_shifts_at_eleven_and_seventeen_vietnam_time(): void
    {
        foreach (['MORNING' => 4, 'AFTERNOON' => 10] as $shift => $utcHour) {
            $this->schedule(['schedule_date' => '2026-11-17', 'shift' => $shift]);
            $this->travelTo(now('UTC')->setTime($utcHour, 0)->subSecond());
            $params = ['startDate' => 'TODAY', 'shift' => $shift];
            $this->search($params)->assertOk()->assertJsonPath('status', 'FOUND');
            $this->travel(1)->second();
            $this->search($params)->assertOk()->assertJsonPath('status', 'EMPTY');
        }
    }

    public function test_specialty_choices_list_only_active_catalog_entries_for_patients(): void
    {
        $active = Specialty::create(['specialty_code' => 'GI', 'specialty_name' => 'Tiêu hóa']);
        Specialty::create(['specialty_code' => 'OFF', 'specialty_name' => 'Ngoại khoa', 'is_active' => 0]);
        $path = '/api/booking-assistant/specialties';
        $this->getJson($path)->assertUnauthorized();
        $this->getJson($path, $this->auth('TECHNICIAN'))->assertForbidden();
        $this->getJson($path, $this->auth('PATIENT'))->assertOk()->assertExactJson([
            ['specialtyId' => $this->doctor->specialty_id, 'specialtyName' => 'Test specialty'],
            ['specialtyId' => $active->specialty_id, 'specialtyName' => 'Tiêu hóa'],
        ]);
    }

    public function test_inactive_specialty_is_never_offered_even_for_doctor_or_unfiltered_searches(): void
    {
        $this->schedule();
        $params = ['startDate' => 'TOMORROW'];
        $this->search($params)->assertOk()->assertJsonPath('status', 'FOUND');
        $this->doctor->specialty->update(['is_active' => 0]);
        foreach ([
            [], ['specialtyId' => $this->doctor->specialty_id], ['specialty' => 'Test specialty'],
            ['doctor' => $this->doctor->full_name],
        ] as $filters) {
            $this->search($params + $filters)->assertOk()->assertJsonPath('status', 'EMPTY')->assertJsonCount(0, 'schedules');
        }
    }

    public function test_specialty_id_excludes_other_departments_even_when_names_match(): void
    {
        $this->doctor->specialty->update(['specialty_name' => 'Ngoại Tiêu hóa']);
        $general = Specialty::create(['specialty_code' => 'GI', 'specialty_name' => 'Tiêu hóa']);
        $this->schedule();
        $params = ['specialty' => 'Tiêu hóa', 'startDate' => 'TOMORROW'];
        $this->search($params)->assertOk()->assertJsonPath('status', 'FOUND');
        $this->search($params + ['specialtyId' => $general->specialty_id])->assertOk()->assertJsonPath('status', 'EMPTY');
    }

    public function test_branches_are_resolved_before_availability_and_a_specific_name_wins(): void
    {
        $this->room->branch->update(['branch_name' => 'Cơ sở Trung Tâm 1']);
        Branch::create(['branch_name' => 'Cơ sở Trung Tâm 10', 'branch_address' => 'B']);
        $this->schedule();
        $this->search(['startDate' => 'TOMORROW', 'branch' => 'trung tam'])
            ->assertOk()->assertJsonPath('status', 'AMBIGUOUS_BRANCH')
            ->assertJsonCount(2, 'branches')->assertJsonCount(0, 'schedules');
        $this->search(['startDate' => 'TOMORROW', 'branch' => 'CS 1'])
            ->assertOk()->assertJsonPath('status', 'FOUND')->assertJsonPath('schedules.0.branchName', 'Cơ sở Trung Tâm 1');
        $this->search(['startDate' => 'TOMORROW', 'branch' => 'Cơ sở Trung Tâm 10'])
            ->assertOk()->assertJsonPath('status', 'EMPTY');
        $this->search(['startDate' => 'TOMORROW', 'branch' => 'Quận 4'])
            ->assertOk()->assertJsonPath('status', 'UNKNOWN_BRANCH');
    }

    public function test_search_matches_vietnamese_names_date_and_shift_and_only_returns_public_card_fields(): void
    {
        $this->doctor->specialty->update(['specialty_name' => 'Da liễu']);
        $this->doctor->update(['full_name' => 'Nguyễn Minh Đức']);
        $this->schedule();
        $slot = $this->schedule(['shift' => 'AFTERNOON', 'note' => 'internal', 'current_booking_count' => 3]);
        $this->schedule(['schedule_date' => '2026-11-19', 'shift' => 'AFTERNOON']);
        $params = ['specialty' => 'da lieu', 'doctor' => 'duc', 'shift' => 'AFTERNOON', 'startDate' => 'TOMORROW'];
        $this->search($params)->assertOk()->assertExactJson([
            'status' => 'FOUND', 'branches' => [], 'schedules' => [[
                'doctorScheduleId' => $slot->doctor_schedule_id, 'doctorName' => 'Nguyễn Minh Đức',
                'specialtyName' => 'Da liễu', 'roomCode' => 'TEST-ROOM', 'branchName' => 'Test branch',
                'scheduleDate' => '2026-11-18', 'shift' => 'AFTERNOON', 'shiftStartTime' => '13:00',
                'shiftEndTime' => '17:00', 'availableSlots' => 2,
            ]],
        ]);
        foreach (['doctor' => 'Hùng', 'specialty' => 'Nội'] as $key => $value) {
            $this->search([$key => $value] + $params)->assertJsonPath('status', 'EMPTY');
        }
    }

    public function test_search_excludes_full_and_finished_shifts_and_orders_the_first_five_slots(): void
    {
        $this->travelTo(now()->setTime(11, 0));
        $this->schedule(['schedule_date' => '2026-11-17']);
        $this->schedule(['schedule_date' => '2026-11-17', 'shift' => 'AFTERNOON', 'current_booking_count' => 5]);
        $this->search(['startDate' => 'TODAY'])->assertOk()->assertJsonPath('status', 'EMPTY');
        foreach ([3, 2, 1] as $offset) {
            foreach (['AFTERNOON', 'MORNING'] as $shift) {
                $this->schedule(['schedule_date' => today()->addDays($offset), 'shift' => $shift]);
            }
        }
        $this->search(['startDate' => 'TODAY', 'endDate' => '2026-11-20'])
            ->assertOk()->assertJsonCount(5, 'schedules')
            ->assertJsonPath('schedules.0.shift', 'MORNING')->assertJsonPath('schedules.0.scheduleDate', '2026-11-18')
            ->assertJsonPath('schedules.4.scheduleDate', '2026-11-20');
    }

    public function test_invalid_and_unbounded_searches_are_rejected(): void
    {
        foreach ([
            [], ['startDate' => '2026-11-16'], ['startDate' => '2026-11-31'],
            ['startDate' => 'DAY_AFTER_TOMORROW', 'endDate' => 'TODAY'],
            ['startDate' => 'TODAY', 'endDate' => '2027-01-01'],
            ['startDate' => 'TODAY', 'shift' => 'NIGHT'], ['startDate' => 'TODAY', 'branch' => ['invalid']],
        ] as $params) {
            $this->search($params)->assertStatus(400);
        }
    }
}
