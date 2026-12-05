<?php

namespace App\Modules\Auth\Resources;

final class RegisterResponse
{
    public static function toResponse(string $email): array
    {
        return ['email' => $email];
    }
}
