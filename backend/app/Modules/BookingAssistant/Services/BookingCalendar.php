<?php

namespace App\Modules\BookingAssistant\Services;

use Illuminate\Support\Carbon;

final class BookingCalendar
{
    public const TIMEZONE = 'Asia/Ho_Chi_Minh';

    public static function now(): Carbon
    {
        return now()->setTimezone(self::TIMEZONE);
    }

    public static function hasEnded(array $schedule, Carbon $now): bool
    {
        $today = $now->toDateString();

        return $schedule['scheduleDate'] < $today
            || ($schedule['scheduleDate'] === $today && $schedule['shiftEndTime'] <= $now->format('H:i'));
    }

    public static function formatDeadline(string $timestamp): string
    {
        return Carbon::parse($timestamp, config('app.timezone'))
            ->setTimezone(self::TIMEZONE)->format('H:i:s d/m/Y');
    }
}
