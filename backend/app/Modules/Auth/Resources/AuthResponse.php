<?php

namespace App\Modules\Auth\Resources;

final class AuthResponse
{
    public static function toResponse(string $token, ?string $role): array
    {
        return ['accessToken' => $token, 'role' => $role];
    }
}
