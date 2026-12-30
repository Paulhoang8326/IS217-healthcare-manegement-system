<?php

namespace App\Modules\BookingAssistant\Services;

use App\Models\Appointment;
use App\Modules\Appointment\Services\AppointmentService;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Arr;

class SessionService
{
    public function __construct(
        private BookingService $booking,
        private ScheduleSearchService $search,
        private AppointmentService $appointments,
    ) {}

    public function state(array $response): string
    {
        return match ($response['status']) {
            'ASK_SYMPTOMS', 'ASK_REASON' => 'COLLECTING_INFO',
            'AWAITING_CONFIRMATION' => 'AWAITING_CONFIRMATION',
            'APPOINTMENT_CREATED', 'PENDING_PAYMENT' => 'PENDING_PAYMENT',
            'PAYMENT_EXPIRED' => 'PAYMENT_EXPIRED',
            'COMPLETED' => 'COMPLETED',
            'DRAFT_CANCELLED', 'CANCELLED' => 'CANCELLED',
            default => 'SEARCHING',
        };
    }

    public function terminal(string $status): bool
    {
        return in_array($status, ['COMPLETED', 'CANCELLED'], true);
    }

    public function resume(int $accountId, array $last): array
    {
        if (isset($last['appointment'])) {
            $fresh = $this->payment($accountId, $last);
            if (($last['emergency'] ?? false) && $fresh['status'] === $last['status']) {
                $fresh['emergency'] = true;
                $fresh['message'] = $last['message'];
            }

            return $fresh;
        }
        $filters = $last['filters'] ?? [];
        if (isset($filters['startDate']) && ($filters['endDate'] ?? $filters['startDate']) < BookingCalendar::now()->toDateString()) {
            return $this->askDate($filters);
        }
        if (isset($last['draft'])) {
            return $this->booking->review($accountId, $last);
        }
        if (isset($last['specialties']) || isset($filters['specialtyId'])) {
            $active = $this->search->activeSpecialties();
            $choices = $last['specialties'] ?? [];
            if (isset($filters['specialtyId'])) {
                $choices[] = ['specialtyId' => $filters['specialtyId'], 'specialtyName' => $filters['specialty'] ?? null];
            }
            foreach ($choices as $choice) {
                if (($active[$choice['specialtyId']] ?? null) != $choice) {
                    $message = $active ? 'Danh mục đã thay đổi. Bạn chọn lại chuyên khoa nhé.'
                        : 'Hiện danh mục chưa có chuyên khoa để chọn. Bạn vui lòng liên hệ lễ tân.';

                    return $this->notice('CLARIFY', $message, Arr::except($filters, ['specialtyId', 'specialty', 'doctor']))
                        + ['specialties' => array_values($active)];
                }
            }
        }
        if (isset($filters['startDate']) && in_array($last['status'], ['FOUND', 'EMPTY'], true)) {
            $fresh = $this->searchAgain($filters) + Arr::only($last, ['symptomGroups']);
            if (Arr::except($fresh, 'message') == Arr::except($last, 'message')) {
                return $last;
            }

            return $fresh;
        }

        return $last;
    }

    public function payment(int $accountId, array $last): array
    {
        $id = $last['appointment']['appointmentId'];
        $appointment = Appointment::whereKey($id)->whereHas('patient', function ($query) use ($accountId) {
            $query->where('account_id', $accountId);
        })->lockForUpdate()->first();
        if ($appointment === null) {
            return $this->notice('CANCELLED', 'Lịch này không còn thuộc hồ sơ hiện tại. Hãy kiểm tra lại hồ sơ.');
        }

        $live = $this->appointments->getById($id);
        $code = $live['appointmentCode'];
        $paymentView = match (true) {
            ($live['paymentProcessingStatus'] ?? null) === 'REFUNDED' => 'refunded',
            ($live['paymentProcessingStatus'] ?? null) === 'PENDING_REFUND' => 'refund',
            $live['status'] === 'CANCELLED' => 'cancelled',
            $live['status'] === 'PAYMENT_EXPIRED' => 'expired',
            $live['paymentStatus'] === 'PAID' && in_array($live['status'], ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'], true) => 'success',
            ($live['paymentProcessingStatus'] ?? null) === 'RECEIVED' => 'processing',
            $live['awaitingDelayedWebhook'] ?? false => 'verifying',
            $live['paymentExpired'] ?? false => 'expired',
            $live['status'] === 'PENDING' && $live['paymentStatus'] === 'UNPAID' => 'waiting',
            default => 'unavailable',
        };
        $state = match ($paymentView) {
            'success' => 'COMPLETED',
            'cancelled' => 'CANCELLED',
            'expired' => 'PAYMENT_EXPIRED',
            default => 'PENDING_PAYMENT',
        };
        $message = match ($paymentView) {
            'success' => "HMS đã xác nhận lịch $code.",
            'cancelled' => "Lịch $code đã được hủy.",
            'expired' => "Lịch $code đã hết hạn giữ chỗ. Bạn muốn tìm lại ca tương tự không? Nhập “Tìm lại” hoặc “Hủy”.",
            'waiting' => "Lịch $code đang chờ thanh toán.".BookingService::deadline($live),
            'processing' => "HMS đã nhận giao dịch cho lịch $code và đang xử lý. Vui lòng chờ cập nhật.",
            'verifying' => "QR của lịch $code đã hết hạn. HMS đang kiểm tra giao dịch đến trễ. Vui lòng chờ cập nhật.",
            'refund' => "Giao dịch cho lịch $code đang chờ xử lý hoàn tiền. Vui lòng liên hệ quầy tiếp nhận để đối soát.",
            'refunded' => "Giao dịch cho lịch $code đã được hoàn tiền.",
            default => "HMS chưa xác minh được trạng thái thanh toán của lịch $code. Vui lòng chờ cập nhật.",
        };
        $response = $this->notice($state, $message, $last['filters'] ?? []);
        $response['appointment'] = BookingService::appointmentSummary($live);

        return $response;
    }

    public function searchAgain(array $filters): array
    {
        $today = BookingCalendar::now()->toDateString();
        if (! isset($filters['startDate']) || ($filters['endDate'] ?? $filters['startDate']) < $today) {
            return $this->askDate($filters);
        }
        $filters['startDate'] = max($today, $filters['startDate']);
        try {
            $result = $this->search->search($filters);
        } catch (BusinessException) {
            return $this->askDate($filters);
        }
        $result['message'] = match ($result['status']) {
            'FOUND' => 'Mình vừa kiểm tra lại lịch. Bạn xem các ca còn trống bên dưới nhé.',
            'AMBIGUOUS_BRANCH' => 'Bạn muốn khám tại cơ sở nào?',
            'UNKNOWN_BRANCH' => 'Bạn cho biết lại tên cơ sở nhé?',
            default => 'Chưa có ca còn chỗ theo yêu cầu. Bạn muốn đổi buổi, ngày hay cơ sở?',
        };
        $result['filters'] = $filters;

        return $result;
    }

    public function notice(string $status, string $message, array $filters = []): array
    {
        $response = ['status' => $status, 'message' => $message, 'branches' => [], 'schedules' => []];
        if ($filters !== []) {
            $response['filters'] = $filters;
        }

        return $response;
    }

    private function askDate(array $filters): array
    {
        return $this->notice('CLARIFY', 'Bạn muốn khám vào ngày nào? Bạn cũng có thể nhập “Đặt lịch mới”.',
            Arr::except($filters, ['startDate', 'endDate']));
    }
}
