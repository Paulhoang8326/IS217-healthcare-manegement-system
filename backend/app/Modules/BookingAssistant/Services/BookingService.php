<?php

namespace App\Modules\BookingAssistant\Services;

use App\Models\ConsultationFee;
use App\Models\DoctorSchedule;
use App\Models\Patient;
use App\Models\Specialty;
use App\Modules\Appointment\Services\AppointmentService;
use App\Modules\Scheduling\Services\DoctorScheduleService;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

class BookingService
{
    private const QUESTIONS = [
        'ASK_SYMPTOMS' => 'Bạn đang có triệu chứng gì? Nếu không có, hãy nhập “Không có triệu chứng”.',
        'ASK_REASON' => 'Bạn muốn đi khám vì lý do gì? Vui lòng nhập tối đa 500 ký tự.',
    ];

    public function __construct(
        private DoctorScheduleService $schedules,
        private AppointmentService $appointments,
    ) {}

    public function reply(int $accountId, array $last, array $input): array
    {
        $result = $this->transition($accountId, $last, $input);
        if (isset($last['filters'])) {
            $result['filters'] = $last['filters'];
        }

        return $result + ['branches' => [], 'schedules' => []];
    }

    private function transition(int $accountId, array $last, array $input): array
    {
        $status = $last['status'];
        $draft = $last['draft'] ?? null;
        $message = trim($input['message']);
        $command = Str::lower(Str::ascii($message, 'vi'));
        if ($draft !== null && in_array($command, ['huy', 'huy dat lich', 'huy ban nhap', 'toi muon huy', 'huy di', 'thoi', 'khong dat'], true)) {
            return ['status' => 'DRAFT_CANCELLED', 'message' => 'Đã bỏ bản nháp. Bạn chưa đặt lịch. Bạn muốn tìm ca khác không?'];
        }

        if ($input['action'] === 'SELECT' && ($status === 'FOUND' || $draft !== null)) {
            $choices = $draft['choices'] ?? ($status === 'FOUND' ? $last['schedules'] : []);
            $card = $choices[(int) $input['selection'] - 1] ?? null;
            if ($card === null) {
                return ['message' => 'Hãy chọn số thứ tự trong danh sách ca đã hiển thị.'] + $last;
            }

            return $this->prepare($accountId, $card, $last);
        }
        if ($draft === null) {
            if ($status === 'FOUND') {
                return ['message' => 'Hãy chọn một ca trước, ví dụ “Chọn ca 1”.'] + $last;
            }

            return ['status' => 'NO_DRAFT', 'message' => 'Chưa có bản nháp để xác nhận. Hãy tìm lịch rồi chọn một ca.'];
        }

        $card = $last['schedules'][0];
        if (preg_match('/^(?:(?:toi|minh) (?:muon )?)?(?:doi(?: sang)?|chon(?: lai)?) ca(?: |$)/', $command)) {
            $help = isset($draft['choices']) && count($draft['choices']) > 1
                ? 'Hãy nhập “Đổi ca” kèm số thứ tự trong danh sách ban đầu, ví dụ “Đổi ca 2”.'
                : 'Bạn có thể nhập “Hủy” rồi tìm lại lịch để chọn ca khác.';

            return ['message' => $help] + $last;
        }
        if (in_array($command, ['sua trieu chung', 'sua ly do', 'sua ly do kham'], true)) {
            $field = $command === 'sua trieu chung' ? 'initialSymptoms' : 'visitReason';
            unset($draft[$field], $draft['confirmationCode']);

            return $this->prompt($draft, $card);
        }

        if ($status === 'AWAITING_CONFIRMATION') {
            if ($input['action'] === 'CONFIRM' && in_array(Str::lower($message), [
                'xác nhận', 'xác nhận đặt lịch', 'xác nhận '.$draft['confirmationCode'],
            ], true)) {
                return $this->prepare($accountId, $card, $last, confirm: true);
            }

            return $this->prompt($draft, $card);
        }

        if ($input['action'] !== 'REPLY' || str_starts_with($command, 'xac nhan')) {
            return $this->prompt($draft, $card);
        }
        $symptoms = $status === 'ASK_SYMPTOMS';
        $limit = $symptoms ? 4000 : 500;
        if (strlen(mb_convert_encoding($message, 'UTF-16LE', 'UTF-8')) > $limit * 2) {
            return ['message' => "Vui lòng nhập tối đa $limit ký tự. ".self::QUESTIONS[$status]] + $last;
        }
        $draft[$symptoms ? 'initialSymptoms' : 'visitReason'] = $message;

        return $this->prompt($draft, $card);
    }

    public function review(int $accountId, array $last): array
    {
        $result = $this->prepare($accountId, $last['schedules'][0], $last, review: true);
        if (isset($last['filters'])) {
            $result['filters'] = $last['filters'];
        }

        return $result + ['branches' => [], 'schedules' => []];
    }

    private function prepare(int $accountId, array $card, array $last, bool $confirm = false, bool $review = false): array
    {
        $patient = Patient::where('account_id', $accountId)->where('is_active', 1)->lockForUpdate()->first();
        if ($patient === null) {
            return ['status' => 'PROFILE_REQUIRED', 'message' => 'Tài khoản chưa có hồ sơ bệnh nhân đang hoạt động. Hãy kiểm tra hồ sơ trước khi đặt lịch.'];
        }
        $unavailable = ['status' => 'SCHEDULE_UNAVAILABLE', 'message' => 'Ca khám đã thay đổi, hết chỗ hoặc đã kết thúc. Bạn vui lòng tìm lại lịch.'];
        $id = $card['doctorScheduleId'];
        if (DoctorSchedule::whereKey($id)->lockForUpdate()->first() === null) {
            return $unavailable;
        }
        $row = $this->schedules->getById($id);
        if (BookingCalendar::hasEnded($row, BookingCalendar::now())
            || $row['currentBookingCount'] >= $row['maxCapacity']) {
            return $unavailable;
        }
        foreach (Arr::except($card, 'availableSlots') as $key => $value) {
            if ($row[$key] !== $value) {
                return $unavailable;
            }
        }
        // Keep the specialty active through the appointment transaction, even if the menu was loaded earlier.
        $specialty = Specialty::whereKey($row['specialtyId'])->lockForUpdate()->first();
        if (! $specialty?->isActive() || $specialty->specialty_name !== $row['specialtyName']) {
            return ['status' => 'SCHEDULE_UNAVAILABLE', 'message' => 'Chuyên khoa này không còn khả dụng. Bạn vui lòng chọn lại chuyên khoa.'];
        }
        $card['availableSlots'] = $row['maxCapacity'] - $row['currentBookingCount'];
        $fee = ConsultationFee::where('specialty_id', $row['specialtyId'])
            ->where('is_active', 1)->lockForUpdate()->first();
        if ($fee === null) {
            return ['status' => 'FEE_UNAVAILABLE', 'message' => 'Chưa có giá khám cho chuyên khoa này. Bạn vui lòng liên hệ cơ sở khám.'];
        }

        $details = [
            'patientId' => $patient->patient_id,
            'patientName' => $patient->full_name,
            'doctorId' => $row['doctorId'],
            'roomId' => $row['roomId'],
            'branchId' => $row['branchId'],
            'feeId' => $fee->fee_id,
            'feeName' => $fee->fee_name,
            'feePrice' => (float) $fee->price,
        ];
        $draft = $last['draft'] ?? [];
        if (! $confirm) {
            if ($draft !== [] && $draft['patientId'] !== $details['patientId']) {
                return ['status' => 'DETAILS_CHANGED', 'message' => 'Hồ sơ bệnh nhân đã thay đổi. Bạn vui lòng tìm lại lịch.'];
            }
            if ($review) {
                $draft['feePrice'] = (float) $draft['feePrice'];
                if (Arr::only($draft, array_keys($details)) == $details) {
                    return $this->prompt($draft, $card);
                }
            }
            $details['choices'] = $draft['choices'] ?? $last['schedules'];
            $details += Arr::only($draft, ['initialSymptoms', 'visitReason']);

            return $this->prompt($details, $card, $draft['confirmationCode'] ?? null);
        }

        $confirmed = $draft;
        $confirmed['feePrice'] = (float) $confirmed['feePrice'];
        foreach ($details as $key => $value) {
            if ($value !== $confirmed[$key]) {
                return ['status' => 'DETAILS_CHANGED', 'message' => 'Hồ sơ, ca hoặc giá khám đã thay đổi. Chưa tạo lịch, bạn vui lòng chọn lại.'];
            }
        }

        try {
            $appointment = $this->appointments->create([
                'patientId' => $patient->patient_id, 'doctorScheduleId' => $id, 'feeId' => $fee->fee_id,
                'initialSymptoms' => $confirmed['initialSymptoms'], 'visitReason' => $confirmed['visitReason'],
            ]);
        } catch (BusinessException $e) {
            if ($e->getMessage() === 'Patient already has an active appointment') {
                return ['status' => 'ACTIVE_APPOINTMENT', 'message' => 'Bạn đã có lịch khám đang hoạt động. Vui lòng kiểm tra lịch hiện có.'];
            }
            throw $e;
        } catch (ResourceNotFoundException) {
            return $unavailable;
        }

        return [
            'status' => 'APPOINTMENT_CREATED',
            'message' => "Đã tạo lịch {$appointment['appointmentCode']}, số thứ tự {$appointment['queueNum']}. Lịch đang chờ thanh toán.".self::deadline($appointment),
            'appointment' => self::appointmentSummary($appointment),
        ];
    }

    public static function deadline(array $appointment): string
    {
        return $appointment['paymentExpiresAt'] === null ? ''
            : ' Hạn giữ chỗ là '.BookingCalendar::formatDeadline($appointment['paymentExpiresAt']).' (giờ Việt Nam).';
    }

    public static function appointmentSummary(array $appointment): array
    {
        $expiresAt = $appointment['paymentExpiresAt'];
        // Live account details are delivered directly to the authenticated payment UI, not via the agent.
        $account = config('sepay.mode') === 'live' ? null : config('sepay.account-number');

        return Arr::only($appointment, [
            'appointmentId', 'appointmentCode', 'queueNum', 'doctorScheduleId', 'doctorName', 'scheduleDate',
            'shift', 'roomCode', 'appointmentTime', 'status', 'paymentStatus', 'expectedPaymentAmount', 'paymentExpiresAt',
            'paymentProcessingStatus', 'paymentExpired', 'awaitingDelayedWebhook',
        ]) + [
            'paymentExpiresAtIso' => $expiresAt === null ? null : Carbon::parse($expiresAt, config('app.timezone'))->toIso8601String(),
            'paymentAccountNumber' => is_string($account) && preg_match('/^\d+$/D', $account) ? $account : null,
        ];
    }

    private function prompt(array $draft, array $card, ?string $previousCode = null): array
    {
        $status = match (true) {
            ! isset($draft['initialSymptoms']) => 'ASK_SYMPTOMS',
            ! isset($draft['visitReason']) => 'ASK_REASON',
            default => 'AWAITING_CONFIRMATION',
        };
        $message = self::QUESTIONS[$status] ?? '';
        if ($status === 'AWAITING_CONFIRMATION') {
            if (! isset($draft['confirmationCode'])) {
                do {
                    $draft['confirmationCode'] = (string) random_int(100000, 999999);
                } while ($draft['confirmationCode'] === $previousCode);
            }
            $price = number_format($draft['feePrice'], floor($draft['feePrice']) === (float) $draft['feePrice'] ? 0 : 2, ',', '.');
            $message = implode("\n", [
                "Hồ sơ {$draft['patientName']} · {$card['specialtyName']} · BS. {$card['doctorName']}",
                "{$card['scheduleDate']} · {$card['shiftStartTime']}–{$card['shiftEndTime']} · {$card['branchName']} · phòng {$card['roomCode']}",
                "{$draft['feeName']} · $price đồng",
                "Triệu chứng — {$draft['initialSymptoms']}",
                "Lý do khám — {$draft['visitReason']}",
                "Chưa giữ chỗ. Gõ “Xác nhận {$draft['confirmationCode']}” để đặt lịch, “Sửa triệu chứng”, “Sửa lý do” hoặc “Hủy”.",
            ]);
        } else {
            $message = "Hồ sơ {$draft['patientName']} · BS. {$card['doctorName']} · {$card['scheduleDate']} lúc {$card['shiftStartTime']}\n"
                .$message.' Gõ “Hủy” để dừng.';
        }

        if (count($draft['choices'] ?? []) > 1) {
            $message .= "\nĐể chọn lại, nhập “Đổi ca” kèm số thứ tự trong danh sách ban đầu.";
        }

        return ['status' => $status, 'message' => $message, 'draft' => $draft, 'schedules' => [$card]];
    }
}
