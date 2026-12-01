<?php

namespace App\Modules\Account\Services;

use App\Shared\Exceptions\DataIntegrityViolationException;
use Illuminate\Database\Eloquent\Model;

final class ProfileConstraints
{
    public static function assertFullNameFits(Model $entity): void
    {
        if ($entity->exists && ! $entity->isDirty('full_name')) {
            return;
        }
        $name = $entity->getAttribute('full_name');
        // Profile names have a 200-byte UTF-8 storage limit.
        // Storage constraint failures use the standard error response.
        if (is_string($name) && strlen($name) > 200) {
            throw new DataIntegrityViolationException('Profile name exceeds the 200-byte limit: '.$entity->getTable().'.full_name');
        }
    }
}
