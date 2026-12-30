<?php

namespace App\Modules\BookingAssistant\Tests;

use App\Models\Appointment;
use App\Models\DoctorSchedule;
use App\Models\PaymentRecord;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Shared\PersonOneModuleTestCase;

class BookingTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const BASE = '/api/booking-assistant';

    private DoctorSchedule $slot;

    private array $auth;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->auth = $this->auth('PATIENT');
        $this->patient->update(['account_id' => $this->account('PATIENT')->account_id]);
        $this->slot = $this->schedule();
        $found = $this->getJson(self::BASE.'/schedules?startDate=TOMORROW', $this->auth)->assertOk()->json();
        $found['message'] = 'Chọn ca';
        $found['filters'] = ['startDate' => '2026-11-18', 'specialty' => 'Test specialty'];
        $id = $this->postJson(self::BASE.'/turns', [
            'messageId' => (string) Str::uuid(), 'message' => 'Tìm lịch', 'expectedVersion' => 0,
            'response' => $found,
        ], $this->auth)->assertOk()->json('conversationId');
        $this->url = self::BASE.'/sessions/'.$id.'/booking';
    }

    private function send(int $version, string $message, string $action = 'REPLY', array $extra = []): array
    {
        $body = $extra + ['action' => $action, 'message' => $message, 'messageId' => (string) Str::uuid(), 'expectedVersion' => $version];

        return $this->postJson($this->url, $body, $this->auth)->assertOk()->json('response');
    }

    private function selectSlot(): array
    {
        return $this->send(1, 'Chọn ca 1', 'SELECT', ['selection' => 1]);
    }

    private function preview(): array
    {
        $selected = $this->selectSlot();
        $this->assertSame('ASK_SYMPTOMS', $selected['status']);
        $this->assertSame('Patient One', $selected['draft']['patientName']);
        $this->assertSame('ASK_REASON', $this->send(2, 'Triệu chứng mẫu')['status']);
        $preview = $this->send(3, 'Khám định kỳ');
        $this->assertSame('AWAITING_CONFIRMATION', $preview['status']);
        $this->assertSame(150000, $preview['draft']['feePrice']);
        $this->assertStringContainsString('Khám định kỳ', $preview['message']);
        $this->assertSame(0, Appointment::count());
        $this->assertSame(0, $this->slot->fresh()->current_booking_count);

        return $preview;
    }

    private function selectAfterRecommendation(): array
    {
        $found = $this->getJson(self::BASE.'/schedules?startDate=TOMORROW', $this->auth)->assertOk()->json();
        $found['message'] = 'Chọn ca';
        $found['symptomGroups'] = ['ho, sổ mũi', 'đau họng'];
        $id = $this->postJson(self::BASE.'/turns', [
            'messageId' => (string) Str::uuid(), 'message' => 'Chọn khoa 1', 'expectedVersion' => 0,
            'response' => $found,
        ], $this->auth)->assertOk()->json('conversationId');
        $this->url = self::BASE.'/sessions/'.$id.'/booking';

        return $this->selectSlot();
    }

    public function test_reported_symptoms_go_straight_to_reason_and_remain_editable_before_confirmation(): void
    {
        $found = $this->getJson(self::BASE.'/schedules?startDate=TOMORROW', $this->auth)->assertOk()->json();
        $found['message'] = 'Chọn ca';
        $found['symptomGroups'] = ['sưng cả hai chân 3 ngày', 'mỏi chân'];
        $id = $this->postJson(self::BASE.'/turns', [
            'messageId' => (string) Str::uuid(), 'message' => 'Ngày mốt', 'expectedVersion' => 0,
            'response' => $found,
        ], $this->auth)->assertOk()->json('conversationId');
        $this->url = self::BASE.'/sessions/'.$id.'/booking';
        $selected = $this->send(1, 'Chọn ca 1', 'SELECT', ['selection' => 1, 'useReportedSymptoms' => true]);
        $this->assertSame('ASK_REASON', $selected['status']);
        $this->assertSame('sưng cả hai chân 3 ngày, mỏi chân', $selected['draft']['initialSymptoms']);
        $this->assertArrayNotHasKey('suggestedSymptoms', $selected['draft']);
        $this->assertStringNotContainsString('giữ phần triệu chứng', $selected['message']);
        $preview = $this->send(2, 'Kiểm tra nguyên nhân');
        $this->assertSame('AWAITING_CONFIRMATION', $preview['status']);
        $this->assertSame('ASK_SYMPTOMS', $this->send(3, 'Sửa triệu chứng')['status']);
        $updated = $this->send(4, 'Sưng hai chân 4 ngày');
        $this->assertSame('Sưng hai chân 4 ngày', $updated['draft']['initialSymptoms']);
        $this->assertSame('Kiểm tra nguyên nhân', $updated['draft']['visitReason']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_suggested_symptoms_require_agreement_and_edits_are_acknowledged_before_cancellation(): void
    {
        $this->patient->update(['full_name' => 'Chưa cập nhật']);
        $selected = $this->selectAfterRecommendation();
        $this->assertStringNotContainsString('Chưa cập nhật', $selected['message']);
        $this->assertStringContainsString('18/11/2026', $selected['message']);
        $this->assertStringContainsString('ho, sổ mũi, đau họng', $selected['message']);
        $this->assertArrayNotHasKey('initialSymptoms', $selected['draft']);
        $reason = $this->send(2, 'Giữ triệu chứng');
        $this->assertSame('ASK_REASON', $reason['status']);
        $this->assertSame('ho, sổ mũi, đau họng', $reason['draft']['initialSymptoms']);
        $this->assertStringNotContainsString('BS.', $reason['message']);
        $preview = $this->send(3, 'Kiểm tra nguyên nhân');
        $this->assertSame('AWAITING_CONFIRMATION', $preview['status']);
        $this->assertStringContainsString('đổi phần triệu chứng', $this->send(4, 'Sửa triệu chứng')['message']);
        $changed = $this->send(5, 'Ho khan năm ngày');
        $this->assertStringContainsString('đã cập nhật triệu chứng', $changed['previewNote']);
        $this->assertSame('Kiểm tra nguyên nhân', $changed['draft']['visitReason']);
        $this->send(6, 'Sửa lý do');
        $revised = $this->send(7, 'Tái khám');
        $this->assertStringContainsString('đã cập nhật lý do', $revised['previewNote']);
        $this->assertSame('Ho khan năm ngày', $revised['draft']['initialSymptoms']);
        $this->assertSame('Tái khám', $revised['draft']['visitReason']);
        $closed = $this->send(8, 'Thôi hôm nay tôi chưa muốn đặt nữa, để khi khác nhé', 'CLOSE');
        $this->assertSame('DRAFT_CANCELLED', $closed['status']);
        $this->assertStringContainsString('Chưa có lịch khám nào được tạo', $closed['message']);
        $this->assertArrayNotHasKey('draft', $closed);
        $this->assertSame(0, Appointment::count());
        $this->assertSame(0, PaymentRecord::count());
        $this->assertSame(0, $this->slot->fresh()->current_booking_count);
    }

    public function test_rejecting_suggested_symptoms_waits_for_new_text(): void
    {
        $this->selectAfterRecommendation();
        $again = $this->send(2, 'Nhập lại');
        $this->assertSame('ASK_SYMPTOMS', $again['status']);
        $this->assertArrayNotHasKey('suggestedSymptoms', $again['draft']);
        $this->assertArrayNotHasKey('initialSymptoms', $again['draft']);
        $reason = $this->send(3, 'Không có triệu chứng');
        $this->assertSame('Không có triệu chứng', $reason['draft']['initialSymptoms']);
        $this->assertSame('ASK_REASON', $reason['status']);
    }

    public function test_confirmation_commits_one_pending_appointment_and_replays_without_booking_again(): void
    {
        $preview = $this->preview();
        $id = (string) Str::uuid();
        $message = 'Xác nhận '.$preview['draft']['confirmationCode'];
        $result = $this->send(4, $message, 'CONFIRM', ['messageId' => $id]);
        $this->assertSame('APPOINTMENT_CREATED', $result['status']);
        $this->assertSame('PENDING', $result['appointment']['status']);
        $this->assertSame('UNPAID', $result['appointment']['paymentStatus']);
        $this->assertSame('2026-11-17T09:30:00', $result['appointment']['paymentExpiresAt']);
        $this->assertSame($result, $this->send(4, $message, 'CONFIRM', ['messageId' => $id]));
        $this->assertSame('NO_DRAFT', $this->send(5, $message, 'CONFIRM')['status']);
        $this->assertSame(1, Appointment::count());
        $this->assertSame(1, PaymentRecord::count());
        $this->assertSame(1, $this->slot->fresh()->current_booking_count);
        $this->assertDatabaseHas('appointment', [
            'patient_id' => $this->patient->patient_id, 'doctor_schedule_id' => $this->slot->doctor_schedule_id,
            'visit_reason' => 'Khám định kỳ', 'initial_symptoms' => 'Triệu chứng mẫu',
        ]);
    }

    public function test_invalid_confirmation_edits_and_draft_cancellation_do_not_book(): void
    {
        $preview = $this->preview();
        $this->assertSame('AWAITING_CONFIRMATION', $this->send(4, 'Xác nhận nhưng đổi ngày', 'CONFIRM')['status']);
        $this->assertSame('ASK_REASON', $this->send(5, 'Sửa lý do')['status']);
        $this->assertSame('ASK_REASON', $this->send(6, str_repeat('a', 501))['status']);
        $revised = $this->send(7, 'Tái khám');
        $this->assertSame('Tái khám', $revised['draft']['visitReason']);
        $this->postJson($this->url, [
            'messageId' => (string) Str::uuid(), 'message' => 'Xác nhận '.$preview['draft']['confirmationCode'],
            'action' => 'CONFIRM', 'expectedVersion' => 4,
        ], $this->auth)->assertConflict();
        $this->assertSame('AWAITING_CONFIRMATION', $this->send(8, 'Xác nhận 000000', 'CONFIRM')['status']);
        $this->assertSame('DRAFT_CANCELLED', $this->send(9, 'Hủy')['status']);
        $this->assertSame('NO_DRAFT', $this->send(10, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_only_an_owned_active_profile_and_an_offered_slot_can_be_selected(): void
    {
        $request = ['messageId' => (string) Str::uuid(), 'message' => 'Chọn ca 1', 'expectedVersion' => 1,
            'action' => 'SELECT', 'selection' => 1];
        $this->postJson($this->url, $request)->assertUnauthorized();
        $this->postJson($this->url, $request, $this->auth('ADMIN'))->assertNotFound();
        $this->postJson($this->url, $request, $this->auth('TECHNICIAN'))->assertForbidden();
        foreach (['patientId', 'doctorScheduleId', 'feeId'] as $key) {
            $this->postJson($this->url, $request + [$key => 99], $this->auth)->assertBadRequest();
        }
        $this->assertSame('FOUND', $this->send(1, 'Ca 2', 'SELECT', ['selection' => 2])['status']);
        $this->patient->update(['is_active' => 0]);
        $this->assertSame('PROFILE_REQUIRED', $this->send(2, 'Ca 1', 'SELECT', ['selection' => 1])['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_switching_slots_keeps_answers_and_requires_the_new_confirmation(): void
    {
        $second = $this->schedule(['shift' => 'AFTERNOON']);
        $found = $this->getJson(self::BASE.'/schedules?startDate=TOMORROW', $this->auth)->assertOk()->json();
        $found['message'] = 'Chọn ca';
        $id = $this->postJson(self::BASE.'/turns', [
            'messageId' => (string) Str::uuid(), 'message' => 'Tìm lịch', 'expectedVersion' => 0,
            'response' => $found,
        ], $this->auth)->assertOk()->json('conversationId');
        $this->url = self::BASE.'/sessions/'.$id.'/booking';
        $preview = $this->preview();
        $old = $preview['draft']['confirmationCode'];
        $updated = $this->send(4, 'Đổi ca 2', 'SELECT', ['selection' => 2]);
        $this->assertSame('AWAITING_CONFIRMATION', $updated['status']);
        $this->assertSame('AFTERNOON', $updated['schedules'][0]['shift']);
        $this->assertSame('Khám định kỳ', $updated['draft']['visitReason']);
        $this->assertSame('Triệu chứng mẫu', $updated['draft']['initialSymptoms']);
        $this->assertNotSame($old, $updated['draft']['confirmationCode']);
        $this->assertSame('AWAITING_CONFIRMATION', $this->send(5, 'Xác nhận '.$old, 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
        $saved = $this->send(6, 'Xác nhận '.$updated['draft']['confirmationCode'], 'CONFIRM');
        $this->assertSame($second->doctor_schedule_id, $saved['appointment']['doctorScheduleId']);
        $this->assertSame(0, $this->slot->fresh()->current_booking_count);
        $this->assertSame(1, $second->fresh()->current_booking_count);
    }

    public function test_change_requests_are_not_recorded_as_symptoms(): void
    {
        $this->selectSlot();
        $help = $this->send(2, 'Tôi muốn đổi ca');
        $this->assertSame('ASK_SYMPTOMS', $help['status']);
        $this->assertArrayNotHasKey('initialSymptoms', $help['draft']);
        $invalid = $this->send(3, 'Đổi ca 2', 'SELECT', ['selection' => 2]);
        $this->assertSame('ASK_SYMPTOMS', $invalid['status']);
        $this->assertArrayNotHasKey('initialSymptoms', $invalid['draft']);
    }

    public function test_disabling_a_specialty_after_search_prevents_selection(): void
    {
        $this->doctor->specialty->update(['is_active' => 0]);
        $this->assertSame('SCHEDULE_UNAVAILABLE', $this->selectSlot()['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_disabling_a_specialty_after_preview_blocks_final_confirmation(): void
    {
        $preview = $this->preview();
        $this->doctor->specialty->update(['is_active' => 0]);
        $reply = $this->send(4, 'Xác nhận '.$preview['draft']['confirmationCode'], 'CONFIRM');
        $this->assertSame('SCHEDULE_UNAVAILABLE', $reply['status']);
        $this->assertArrayNotHasKey('draft', $reply);
        $this->assertSame(0, Appointment::count());
        $this->assertSame(0, PaymentRecord::count());
        $this->assertSame(0, $this->slot->fresh()->current_booking_count);
    }

    private function emergencyTurn(int $version): array
    {
        return [
            'messageId' => (string) Str::uuid(),
            'conversationId' => Str::between($this->url, '/sessions/', '/booking'),
            'message' => 'Tôi đang rất khó thở', 'expectedVersion' => $version,
            'response' => ['status' => 'CLARIFY', 'emergency' => true, 'message' => 'Hãy gọi cấp cứu ngay.',
                'branches' => [], 'schedules' => []],
        ];
    }

    public function test_emergency_interrupts_a_draft_and_blocks_an_old_confirmation_code(): void
    {
        $preview = $this->preview();
        $turn = $this->emergencyTurn(4);
        $turn['message'] = str_repeat('a', 2100).' '.$turn['message'];
        $this->postJson(self::BASE.'/turns', $turn, $this->auth)->assertOk()
            ->assertJsonPath('response.emergency', true)->assertJsonMissingPath('response.draft');
        $this->assertSame('NO_DRAFT', $this->send(5, 'Xác nhận '.$preview['draft']['confirmationCode'], 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_emergency_during_payment_survives_polling_and_preserves_the_existing_appointment(): void
    {
        $this->preview();
        $appointment = $this->send(4, 'Xác nhận', 'CONFIRM')['appointment'];
        $turn = $this->emergencyTurn(5);
        $url = self::BASE.'/sessions/active';
        $warning = $this->postJson(self::BASE.'/turns', $turn, $this->auth)->assertOk()
            ->assertJsonPath('sessionStatus', 'PENDING_PAYMENT')->assertJsonPath('response.emergency', true)
            ->assertJsonPath('response.appointment.appointmentId', $appointment['appointmentId'])->json();
        $this->postJson(self::BASE.'/turns', $turn, $this->auth)->assertExactJson($warning);
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.version', 6)
            ->assertJsonPath('session.current.emergency', true)
            ->assertJsonPath('session.current.message', $turn['response']['message']);
        $this->postJson('/api/appointments/sepay/webhook', [
            'id' => 2368, 'transferType' => 'in', 'transferAmount' => 150000,
            'accountNumber' => '123456', 'content' => 'Payment '.$appointment['appointmentCode'],
        ], ['X-Secret-Key' => 'webhook-test-secret'])->assertOk();
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.status', 'COMPLETED')
            ->assertJsonPath('session.current.appointment.paymentStatus', 'PAID')
            ->assertJsonMissingPath('session.current.emergency');
        $this->assertSame(1, Appointment::count());
    }

    public function test_changed_schedule_cannot_be_confirmed(): void
    {
        $this->preview();
        $this->slot->update(['schedule_date' => '2026-11-19']);
        $this->assertSame('SCHEDULE_UNAVAILABLE', $this->send(4, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_missing_fee_is_reported_before_collecting_symptoms(): void
    {
        $this->fee->update(['is_active' => 0]);
        $this->assertSame('FEE_UNAVAILABLE', $this->selectSlot()['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_changed_fee_requires_another_review(): void
    {
        $this->preview();
        $this->fee->update(['price' => '180000.00']);
        $this->assertSame('DETAILS_CHANGED', $this->send(4, 'Xác nhận đặt lịch', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_profile_unlinked_during_review_cannot_be_used(): void
    {
        $this->preview();
        $this->patient->update(['account_id' => null]);
        $this->assertSame('PROFILE_REQUIRED', $this->send(4, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_rechecks_remaining_capacity(): void
    {
        $this->preview();
        $this->slot->update(['current_booking_count' => 5]);
        $this->assertSame('SCHEDULE_UNAVAILABLE', $this->send(4, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_shift_that_ended_today_is_not_booked(): void
    {
        $this->preview();
        Carbon::setTestNow(Carbon::parse('2026-11-18 11:00:00'));
        $this->auth = $this->auth('PATIENT');
        $this->assertSame('SCHEDULE_UNAVAILABLE', $this->send(4, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_confirmation_rechecks_the_shift_at_vietnam_closing_time(): void
    {
        $this->preview();
        $this->travelTo(Carbon::parse('2026-11-18 04:00:00', 'UTC'));
        $this->auth = $this->auth('PATIENT');
        $this->assertSame('SCHEDULE_UNAVAILABLE', $this->send(4, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
    }

    public function test_resume_drops_yesterdays_date_at_vietnam_midnight(): void
    {
        $this->travelTo(Carbon::parse('2026-11-18 17:00:00', 'UTC'));
        $this->getJson(self::BASE.'/sessions/active', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('session.current.status', 'CLARIFY')
            ->assertJsonMissingPath('session.current.filters.startDate')
            ->assertJsonPath('session.current.filters.specialty', 'Test specialty');
    }

    public function test_payment_deadline_crosses_local_midnight_without_changing_the_reservation(): void
    {
        $this->preview();
        $this->travelTo(Carbon::parse('2026-11-17 16:55:00', 'UTC'));
        $this->auth = $this->auth('PATIENT');
        $result = $this->send(4, 'Xác nhận', 'CONFIRM');
        $this->assertSame('2026-11-18T00:25:00+07:00', Carbon::parse($result['appointment']['paymentExpiresAtIso'])
            ->setTimezone('Asia/Ho_Chi_Minh')->toIso8601String());
        $this->assertSame('123456', $result['appointment']['paymentAccountNumber']);
        $this->assertStringContainsString('00:25:00 18/11/2026 (giờ Việt Nam)', $result['message']);

        $this->travel(1799)->seconds();
        $pending = $this->getJson(self::BASE.'/sessions/active', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('session.status', 'PENDING_PAYMENT');
        $this->assertStringContainsString('00:25:00 18/11/2026', $pending->json('session.current.message'));
        $this->travel(1)->second();
        $this->getJson(self::BASE.'/sessions/active', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('session.status', 'PENDING_PAYMENT')
            ->assertJsonPath('session.current.appointment.awaitingDelayedWebhook', true);
        $this->travel(60)->seconds();
        $this->getJson(self::BASE.'/sessions/active', $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('session.status', 'PAYMENT_EXPIRED');
    }

    public function test_existing_active_appointment_is_respected(): void
    {
        $this->preview();
        $this->postJson('/api/appointments', $this->booking($this->slot), $this->auth)->assertCreated();
        $this->assertSame('ACTIVE_APPOINTMENT', $this->send(4, 'Xác nhận', 'CONFIRM')['status']);
        $this->assertSame(1, Appointment::count());
        $this->assertSame(1, $this->slot->fresh()->current_booking_count);
    }

    public function test_failure_writing_the_confirmation_rolls_back_the_reservation(): void
    {
        $this->preview();
        DB::connection()->beforeExecuting(function (string $query): void {
            if (str_contains($query, 'insert into `booking_chat_turns`')) {
                throw new \RuntimeException('Simulated chat storage failure');
            }
        });
        $this->postJson($this->url, [
            'messageId' => (string) Str::uuid(), 'message' => 'Xác nhận đặt lịch',
            'action' => 'CONFIRM', 'expectedVersion' => 4,
        ], $this->auth)->assertServerError();
        $this->assertSame(0, Appointment::count());
        $this->assertSame(0, PaymentRecord::count());
        $this->assertSame(0, $this->slot->fresh()->current_booking_count);
        $this->assertDatabaseCount('booking_chat_turns', 4);
    }

    public function test_resume_refreshes_capacity_without_changing_a_selection_in_another_tab(): void
    {
        $this->slot->update(['current_booking_count' => 5]);
        $this->getJson(self::BASE.'/sessions/active?resume=0', $this->auth)
            ->assertJsonPath('session.current.status', 'FOUND')->assertJsonPath('session.version', 1);
        $this->getJson(self::BASE.'/sessions/active', $this->auth)->assertOk()
            ->assertJsonPath('session.current.status', 'EMPTY')->assertJsonPath('session.version', 2);
        $this->postJson($this->url, ['messageId' => (string) Str::uuid(), 'message' => 'Chọn ca 1',
            'expectedVersion' => 1, 'selection' => 1, 'action' => 'SELECT'], $this->auth)->assertConflict();
        $this->assertSame(0, Appointment::count());
    }

    public function test_resume_reprices_draft_and_invalidates_the_previous_confirmation(): void
    {
        $old = $this->preview()['draft']['confirmationCode'];
        $this->travel(45)->minutes();
        $this->auth = $this->auth('PATIENT');
        $url = self::BASE.'/sessions/active';
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.status', 'AWAITING_CONFIRMATION')
            ->assertJsonPath('session.version', 4)->assertJsonPath('session.current.draft.confirmationCode', $old);
        $this->fee->update(['price' => '180000.00']);
        $new = $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.current.draft.feePrice', 180000)
            ->assertJsonPath('session.version', 5)->assertJsonPath('session.current.draft.visitReason', 'Khám định kỳ')
            ->json('session.current.draft.confirmationCode');
        $this->assertNotSame($old, $new);
        $this->assertSame('AWAITING_CONFIRMATION', $this->send(5, 'Xác nhận '.$old, 'CONFIRM')['status']);
        $this->assertSame(0, Appointment::count());
        $this->patient->update(['is_active' => 0]);
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.current.status', 'PROFILE_REQUIRED')
            ->assertJsonMissingPath('session.current.draft');
    }

    public function test_pending_session_finishes_only_when_hms_confirms_payment(): void
    {
        $this->preview();
        $appointment = $this->send(4, 'Xác nhận', 'CONFIRM')['appointment'];
        $url = self::BASE.'/sessions/active';
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.status', 'PENDING_PAYMENT')
            ->assertJsonPath('session.current.appointment.paymentExpiresAt', '2026-11-17T09:30:00');
        $this->assertSame('PENDING_PAYMENT', $this->send(5, 'Tôi đã thanh toán')['status']);
        $this->postJson('/api/appointments/sepay/webhook', [
            'id' => 1234, 'transferType' => 'in', 'transferAmount' => 150000,
            'accountNumber' => '123456', 'content' => 'Payment '.$appointment['appointmentCode'],
        ], ['X-Secret-Key' => 'webhook-test-secret'])->assertOk();
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.status', 'COMPLETED')
            ->assertJsonPath('session.active', false)->assertJsonPath('session.current.appointment.paymentStatus', 'PAID');
        $this->getJson($url, $this->auth)->assertExactJson(['session' => null]);
        $this->getJson(Str::beforeLast($this->url, '/booking'), $this->auth)->assertJsonPath('status', 'COMPLETED');
        $this->assertSame(1, Appointment::count());
    }

    public function test_live_booking_hides_payment_instructions_until_delayed_transfer_is_applied(): void
    {
        config(['sepay.mode' => 'live', 'sepay.bank' => 'BIDV', 'sepay.account-number' => '123456',
            'sepay.virtual-account' => '96247EXAMPLE', 'sepay.live-webhook-secret' => 'live-test-only']);
        $this->preview();
        $booking = $this->send(4, 'Xác nhận', 'CONFIRM')['appointment'];
        $url = self::BASE.'/sessions/active';
        $this->travel(30)->minutes();
        $this->auth = $this->auth('PATIENT');
        $this->getJson($url, $this->auth)->assertOk()
            ->assertJsonPath('session.current.appointment.awaitingDelayedWebhook', true);
        $this->assertSame('PENDING_PAYMENT', $this->send(5, 'Tìm lại', 'RETRY')['status']);
        $this->assertDatabaseCount('appointment', 1);

        $this->postJson('/api/appointments/sepay/webhook', [
            'id' => 999, 'transferType' => 'in', 'transferAmount' => 150000,
            'gateway' => 'BIDV', 'accountNumber' => '123456', 'subAccount' => '96247EXAMPLE',
            'content' => strtolower(str_replace('-', '', $booking['appointmentCode'])),
            'transactionDate' => '2026-11-17 09:29:55',
        ], ['Authorization' => 'Apikey live-test-only'])->assertOk();
        $this->getJson($url, $this->auth)->assertOk()
            ->assertJsonPath('session.status', 'COMPLETED')
            ->assertJsonPath('session.current.appointment.paymentStatus', 'PAID');
    }

    public function test_expiry_follows_hms_deadline_and_retry_searches_without_rebooking(): void
    {
        $this->preview();
        $this->send(4, 'Xác nhận', 'CONFIRM');
        $this->travel(30)->minutes();
        $this->auth = $this->auth('PATIENT');
        $url = self::BASE.'/sessions/active';
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.status', 'PENDING_PAYMENT')
            ->assertJsonPath('session.version', 5)->assertJsonPath('session.active', true)
            ->assertJsonPath('session.current.appointment.awaitingDelayedWebhook', true);
        $this->assertDatabaseHas('appointment', ['status' => 'PENDING']);
        $this->artisan('appointments:expire-payment-reservations')->assertExitCode(0);
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('session.current.appointment.status', 'PAYMENT_EXPIRED')
            ->assertJsonPath('session.version', 6);
        $again = $this->send(6, 'Tìm lại', 'RETRY');
        $this->assertSame('FOUND', $again['status']);
        $this->assertSame('Test specialty', $again['filters']['specialty']);
        $this->assertSame($this->slot->doctor_schedule_id, $again['schedules'][0]['doctorScheduleId']);
        $this->assertSame(1, Appointment::count());
        $this->assertSame(0, $this->slot->fresh()->current_booking_count);
    }

    public function test_closing_pending_session_preserves_appointment_and_history(): void
    {
        $this->preview();
        $this->send(4, 'Xác nhận', 'CONFIRM');
        $url = Str::beforeLast($this->url, '/booking');
        $this->postJson($url.'/close', ['expectedVersion' => 5], $this->auth)->assertOk()
            ->assertJsonPath('active', false)->assertJsonPath('status', 'PENDING_PAYMENT');
        $this->getJson(self::BASE.'/sessions/active', $this->auth)->assertExactJson(['session' => null]);
        $this->assertDatabaseHas('appointment', ['status' => 'PENDING']);
        $this->travel(45)->minutes();
        $this->auth = $this->auth('PATIENT');
        $this->getJson($url, $this->auth)->assertOk()->assertJsonPath('active', false)
            ->assertJsonPath('current.status', 'PAYMENT_EXPIRED');
        $this->getJson(self::BASE.'/sessions/active', $this->auth)->assertExactJson(['session' => null]);
    }
}
