<?php

namespace App\Modules\BookingAssistant\Services;

use App\Modules\BookingAssistant\Repositories\BranchRepository;
use App\Modules\Catalog\Services\SpecialtyService;
use App\Modules\Scheduling\Services\DoctorScheduleService;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

class ScheduleSearchService
{
    public function __construct(
        private DoctorScheduleService $schedules,
        private BranchRepository $branches,
        private SpecialtyService $specialties,
    ) {}

    public function activeSpecialties(): array
    {
        $choices = [];
        foreach ($this->specialties->getAll() as $specialty) {
            if ($specialty['active']) {
                $choices[$specialty['specialtyId']] = Arr::only($specialty, ['specialtyId', 'specialtyName']);
            }
        }

        return $choices;
    }

    public function search(array $filters): array
    {
        $now = BookingCalendar::now();
        $today = $now->copy()->startOfDay();
        $start = $this->date($filters['startDate'], $today);
        $end = isset($filters['endDate']) ? $this->date($filters['endDate'], $today) : $start;
        if ($start < $today || $end < $start || $start->diffInDays($end) >= 31) {
            throw new BusinessException('Chọn tối đa 31 ngày liên tiếp, bắt đầu từ hôm nay hoặc sau đó.');
        }

        $branchId = null;
        if (isset($filters['branch'])) {
            $matches = $this->matchBranches($filters['branch']);
            if (count($matches) !== 1) {
                return [
                    'status' => $matches === [] ? 'UNKNOWN_BRANCH' : 'AMBIGUOUS_BRANCH',
                    'branches' => array_values($matches),
                    'schedules' => [],
                ];
            }
            $branchId = array_key_first($matches);
        }

        $rows = $this->schedules->getAll(null, $start->toDateString(), $end->toDateString(), null, null);
        $active = $this->activeSpecialties();
        $cards = [];
        foreach ($rows as $row) {
            if (! isset($active[$row['specialtyId']])
                || $row['currentBookingCount'] >= $row['maxCapacity']
                || BookingCalendar::hasEnded($row, $now)
                || ($branchId !== null && $row['branchId'] !== $branchId)
                || (isset($filters['shift']) && $row['shift'] !== $filters['shift'])
                || (isset($filters['specialtyId'])
                    ? $row['specialtyId'] !== (int) $filters['specialtyId']
                    : ! $this->matchesName($row['specialtyName'], $filters['specialty'] ?? null))
                || ! $this->matchesName($row['doctorName'], $filters['doctor'] ?? null)) {
                continue;
            }

            $cards[] = Arr::only($row, [
                'doctorScheduleId', 'doctorName', 'specialtyName', 'branchName', 'roomCode',
                'scheduleDate', 'shift', 'shiftStartTime', 'shiftEndTime',
            ]) + ['availableSlots' => $row['maxCapacity'] - $row['currentBookingCount']];
            if (count($cards) === 5) {
                break;
            }
        }

        return ['status' => $cards === [] ? 'EMPTY' : 'FOUND', 'branches' => [], 'schedules' => $cards];
    }

    private function date(string $value, Carbon $today): Carbon
    {
        $offset = match ($value) {
            'TODAY' => 0,
            'TOMORROW' => 1,
            'DAY_AFTER_TOMORROW' => 2,
            default => null,
        };
        if ($offset !== null) {
            return $today->copy()->addDays($offset);
        }
        if (! preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $parts)
            || ! checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
            throw new BusinessException('Ngày khám không hợp lệ.');
        }

        return Carbon::parse($value, $today->getTimezone());
    }

    private function normalize(string $name): string
    {
        $ascii = strtolower(Str::ascii($name, 'vi'));

        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', $ascii));
    }

    private function matchesName(?string $name, ?string $filter): bool
    {
        if ($filter === null) {
            return true;
        }
        $needle = $this->normalize($filter);

        return $needle !== '' && str_contains(' '.$this->normalize($name ?? '').' ', ' '.$needle.' ');
    }

    private function matchBranches(string $query): array
    {
        $exact = [];
        $partial = [];
        $normalized = $this->normalize($query);
        $name = (string) preg_replace('/^(co so|chi nhanh|cs) /', '', $normalized);
        foreach ($this->branches->names() as $id => $branch) {
            if ($this->normalize($branch) === $normalized) {
                $exact[$id] = $branch;
            } elseif ($this->matchesName($branch, $name)) {
                $partial[$id] = $branch;
            }
        }

        return $exact ?: $partial;
    }
}
