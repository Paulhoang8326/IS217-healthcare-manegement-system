<?php

namespace App\Modules\Report\Resources;

final class RevenueBreakdownResponse
{
    public static function toListJson(array $groups): string
    {
        $items = [];
        foreach ($groups as $key => $group) {
            $items[] = '{"key":'.json_encode((string) $key, JSON_THROW_ON_ERROR)
                .',"totalAmount":'.$group['totalAmount']
                .',"transactionCount":'.$group['transactionCount'].'}';
        }

        return '['.implode(',', $items).']';
    }
}
