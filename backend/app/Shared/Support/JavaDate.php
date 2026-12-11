<?php

namespace App\Shared\Support;

use DateTimeInterface;

final class JavaDate
{
    public static function localDate(?DateTimeInterface $value): ?string
    {
        return $value?->format('Y-m-d');
    }

    public static function localDateTime(?DateTimeInterface $value): ?string
    {
        if ($value === null) {
            return null;
        }
        // Jackson's ISO LocalDateTime omits a zero fraction and trims redundant
        // trailing zeros; preserve every microsecond available in PHP/DB.
        $fraction = rtrim($value->format('u'), '0');

        return $value->format('Y-m-d\TH:i:s').($fraction === '' ? '' : '.'.$fraction);
    }
}
