<?php

namespace App\Modules\BookingAssistant\Tests;

use App\Models\Account;
use App\Models\Specialty;
use App\Shared\Auth\JwtServiceImpl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Shared\PersonOneModuleTestCase;

class ConversationTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const TURNS = '/api/booking-assistant/turns';

    private const SESSIONS = '/api/booking-assistant/sessions/';

    private function turn(?string $id = null, int $version = 0): array
    {
        $data = [
            'messageId' => (string) Str::uuid(),
            'expectedVersion' => $version,
            'message' => 'Tìm lịch Da liễu '.$version,
            'response' => [
                'message' => 'Bạn muốn khám ở cơ sở nào?',
                'status' => 'AMBIGUOUS_BRANCH',
                'filters' => ['startDate' => '2026-11-18', 'specialty' => 'Da liễu', 'branch' => 'Trung Tâm'],
                'branches' => ['Trung Tâm 1', 'Trung Tâm 2'],
                'schedules' => [],
            ],
        ];
        if ($id !== null) {
            $data['conversationId'] = $id;
        }

        return $data;
    }

    public function test_only_recent_turns_load_in_order_and_older_retries_are_idempotent(): void
    {
        $auth = $this->auth('PATIENT');
        $first = $this->turn();
        $saved = $this->postJson(self::TURNS, $first, $auth)->assertOk()->json();
        $id = $saved['conversationId'];
        for ($i = 1; $i < 7; $i++) {
            $this->postJson(self::TURNS, $this->turn($id, $i), $auth)->assertOk()->assertJsonPath('version', $i + 1);
        }
        $this->getJson(self::SESSIONS.$id, $auth)->assertOk()->assertJsonCount(5, 'turns')
            ->assertJsonPath('version', 7)->assertJsonPath('turns.0.version', 3)
            ->assertJsonPath('turns.4.message', 'Tìm lịch Da liễu 6')
            ->assertJsonPath('turns.4.response.filters.specialty', 'Da liễu');
        $this->getJson(self::SESSIONS.$id.'?beforeVersion=3', $auth)->assertOk()
            ->assertJsonCount(2, 'turns')->assertJsonPath('turns.0.version', 1)
            ->assertJsonPath('hasMore', false)->assertJsonPath('current', null)->assertJsonPath('version', 7);
        $this->postJson(self::TURNS, $first, $auth)->assertOk()->assertExactJson($saved);
        $this->getJson(self::TURNS.'/'.$first['messageId'], $auth)->assertExactJson(['turn' => $saved]);
        $this->assertDatabaseCount('booking_chat_turns', 7);
        $raw = DB::table('booking_chat_turns')->value('payload');
        $this->assertStringNotContainsString('Trung T', $raw);
        $this->assertStringNotContainsString('specialty', $raw);
    }

    public function test_accounts_cannot_read_or_continue_each_others_conversations(): void
    {
        $auth = $this->auth('PATIENT');
        $other = Account::create(['email' => 'other@booking.test', 'role_id' => $this->account('PATIENT')->role_id]);
        $otherAuth = ['Authorization' => 'Bearer '.app(JwtServiceImpl::class)->generateToken($other->account_id, $other->email, 'PATIENT')];
        $first = $this->turn();
        $this->postJson(self::TURNS, $first)->assertUnauthorized();
        $this->postJson(self::TURNS, $first, $this->auth('TECHNICIAN'))->assertForbidden();
        $id = $this->postJson(self::TURNS, $first, $auth)->assertOk()->json('conversationId');
        $this->getJson(self::SESSIONS.$id, $otherAuth)->assertNotFound();
        $this->getJson(self::SESSIONS.'active', $otherAuth)->assertExactJson(['session' => null]);
        $this->getJson(rtrim(self::SESSIONS, '/'), $otherAuth)->assertJsonCount(0, 'sessions');
        $this->postJson(self::SESSIONS.$id.'/close', ['expectedVersion' => 1], $otherAuth)->assertNotFound();
        $this->getJson(self::TURNS.'/'.$first['messageId'], $otherAuth)->assertExactJson(['turn' => null]);
        $this->postJson(self::TURNS, $this->turn($id, 1), $otherAuth)->assertNotFound();
        $this->postJson(self::TURNS, $first, $otherAuth)->assertOk()->assertJsonMissing(['conversationId' => $id]);
    }

    public function test_concurrent_turns_cannot_overwrite_each_other_or_reuse_ids_for_different_messages(): void
    {
        $auth = $this->auth('PATIENT');
        $first = $this->turn();
        $id = $this->postJson(self::TURNS, $first, $auth)->assertOk()->json('conversationId');
        $next = $this->turn($id, 1);
        $this->postJson(self::TURNS, $next, $auth)->assertOk()->assertJsonPath('version', 2);
        $this->postJson(self::TURNS, $next, $auth)->assertOk()->assertJsonPath('version', 2);
        $this->postJson(self::TURNS, $this->turn($id, 1), $auth)->assertConflict();
        $this->postJson(self::TURNS, $this->turn($id, 3), $auth)->assertConflict();
        $first['message'] = 'Đổi ngày';
        $this->postJson(self::TURNS, $first, $auth)->assertConflict();
        $this->assertDatabaseCount('booking_chat_turns', 2);
    }

    public function test_specialty_choices_and_filters_without_a_date_survive_reload(): void
    {
        $auth = $this->auth('PATIENT');
        $turn = $this->turn();
        $turn['response']['specialties'] = [['specialtyId' => 7, 'specialtyName' => 'Tiêu hóa']];
        $turn['response']['filters'] = ['shift' => 'MORNING'];
        $id = $this->postJson(self::TURNS, $turn, $auth)->assertOk()->json('conversationId');
        $this->getJson(self::SESSIONS.$id, $auth)->assertOk()
            ->assertJsonPath('turns.0.response.specialties', $turn['response']['specialties'])
            ->assertJsonPath('turns.0.response.filters', $turn['response']['filters']);
    }

    public function test_resume_replaces_a_withdrawn_menu_or_selection_and_keeps_the_shift(): void
    {
        $auth = $this->auth('PATIENT');
        $replacement = Specialty::create(['specialty_code' => 'GI', 'specialty_name' => 'Tiêu hóa']);
        $choice = ['specialtyId' => $this->doctor->specialty_id, 'specialtyName' => 'Test specialty'];
        foreach ([true, false] as $menu) {
            $this->doctor->specialty->update(['is_active' => 1]);
            $turn = $this->turn();
            $turn['response'] = ['status' => 'CLARIFY', 'message' => 'Chọn khoa', 'branches' => [], 'schedules' => [],
                'filters' => ['shift' => 'MORNING']];
            if ($menu) {
                $turn['response']['specialties'] = [$choice];
            } else {
                $turn['response']['filters'] += ['specialtyId' => $choice['specialtyId'], 'specialty' => $choice['specialtyName']];
            }
            $id = $this->postJson(self::TURNS, $turn, $auth)->assertOk()->json('conversationId');
            $this->doctor->specialty->update(['is_active' => 0]);
            $this->getJson(self::SESSIONS.$id, $auth)->assertOk()->assertJsonPath('version', 2)
                ->assertJsonPath('current.filters', ['shift' => 'MORNING'])
                ->assertJsonCount(1, 'current.specialties')
                ->assertJsonPath('current.specialties.0.specialtyId', $replacement->specialty_id);
            $this->getJson(self::SESSIONS.$id, $auth)->assertOk()->assertJsonPath('version', 2);
        }
    }

    public function test_turn_validation_rejects_extra_fields_and_accepts_clarification_without_filters(): void
    {
        $auth = $this->auth('PATIENT');
        $turn = $this->turn();
        $turn['response']['filters']['accountId'] = 5;
        $this->postJson(self::TURNS, $turn, $auth)->assertBadRequest();
        unset($turn['response']['filters']);
        $turn['response']['status'] = 'CLARIFY';
        $turn['response']['branches'] = [];
        $this->postJson(self::TURNS, $turn, $auth)->assertOk();
        $this->assertDatabaseCount('booking_chat_turns', 1);
    }

    public function test_start_close_and_retry_only_affect_the_intended_conversation(): void
    {
        $auth = $this->auth('PATIENT');
        $url = rtrim(self::SESSIONS, '/');
        $this->getJson($url.'/active', $auth)->assertExactJson(['session' => null]);
        $request = ['requestId' => (string) Str::uuid()];
        $id = $this->postJson($url, $request, $auth)->assertOk()->assertJsonPath('active', true)
            ->assertJsonPath('version', 0)->assertJsonCount(0, 'turns')->json('conversationId');
        $this->postJson(self::TURNS, $this->turn($id), $auth)->assertOk();
        $this->postJson($url, $request, $auth)->assertOk()->assertJsonPath('version', 1);
        $this->postJson($url.'/'.$id.'/close', ['expectedVersion' => 0], $auth)->assertConflict();
        $this->postJson(self::TURNS, $this->turn() + ['replaces' => null], $auth)->assertConflict();
        $oldTab = $this->turn() + ['replaces' => ['conversationId' => $id, 'version' => 0]];
        $this->postJson(self::TURNS, $oldTab, $auth)->assertConflict();

        $second = $this->postJson($url, [], $auth)->assertOk()->json('conversationId');
        $oldTab['replaces']['version'] = 1;
        $this->postJson(self::TURNS, $oldTab, $auth)->assertConflict();
        $this->postJson($url, $request, $auth)->assertOk()->assertJsonPath('active', false);
        $this->getJson($url.'/active', $auth)->assertJsonPath('session.conversationId', $second);
        $this->postJson(self::TURNS, $this->turn($id, 1), $auth)->assertConflict();
        $this->getJson($url, $auth)->assertJsonCount(2, 'sessions')->assertJsonPath('sessions.0.active', true)
            ->assertJsonPath('sessions.1.status', 'CANCELLED')->assertJsonMissingPath('sessions.1.turns');
        $this->getJson($url.'/'.$id, $auth)->assertJsonCount(1, 'turns')->assertJsonPath('current', null);
        $this->postJson($url.'/'.$second.'/close', ['expectedVersion' => 0], $auth)->assertOk()->assertJsonPath('active', false);
        $this->getJson($url.'/active', $auth)->assertExactJson(['session' => null]);
    }

    public function test_legacy_turns_are_recovered_once_without_reopening_closed_sessions(): void
    {
        $auth = $this->auth('PATIENT');
        $first = $this->postJson(self::TURNS, $this->turn(), $auth)->assertOk()->json('conversationId');
        $this->travel(1)->seconds();
        $latest = $this->postJson(self::TURNS, $this->turn(), $auth)->assertOk()->json('conversationId');
        DB::table('booking_chat_sessions')->where('account_id', $this->account('PATIENT')->account_id)->delete();
        $this->getJson(self::SESSIONS.'active', $auth)->assertOk()->assertJsonPath('session.conversationId', $latest);
        $this->getJson(self::SESSIONS.$first, $auth)->assertOk()->assertJsonPath('active', false);
        $this->postJson(self::SESSIONS.$latest.'/close', ['expectedVersion' => 1], $auth)->assertOk();
        $this->getJson(self::SESSIONS.'active', $auth)->assertExactJson(['session' => null]);
        $this->assertDatabaseCount('booking_chat_sessions', 2);
    }

    public function test_idle_search_survives_new_token_and_drops_only_dates_that_passed(): void
    {
        $id = $this->postJson(self::TURNS, $this->turn(), $this->auth('PATIENT'))->assertOk()->json('conversationId');
        $this->travel(45)->minutes();
        $this->getJson(self::SESSIONS.'active', $this->auth('PATIENT'))->assertOk()
            ->assertJsonPath('session.conversationId', $id)->assertJsonPath('session.version', 1)
            ->assertJsonPath('session.current.filters.startDate', '2026-11-18');
        $this->travel(2)->days();
        $auth = $this->auth('PATIENT');
        $this->getJson(self::SESSIONS.'active', $auth)->assertOk()->assertJsonPath('session.status', 'SEARCHING')
            ->assertJsonPath('session.current.status', 'CLARIFY')->assertJsonMissingPath('session.current.filters.startDate')
            ->assertJsonPath('session.current.filters.specialty', 'Da liễu');
        $this->getJson(self::SESSIONS.'active', $auth)->assertJsonPath('session.version', 2);
    }
}
