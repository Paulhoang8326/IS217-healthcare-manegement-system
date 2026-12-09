<?php

namespace App\Modules\Facility\Resources;

use App\Models\Bed;

final class BedResponse
{
    public static function toResponse(Bed $bed): array
    {
        // The raw attribute keeps the request scale on create, like the unsaved Java BigDecimal.
        $price = $bed->getAttributes()['price'] ?? null;

        return [
            'bedId' => $bed->bed_id,
            'price' => $price === null ? null : (float) $price,
            'status' => $bed->getAttribute('status')->value,
            'roomId' => $bed->room_id,
        ];
    }
}
