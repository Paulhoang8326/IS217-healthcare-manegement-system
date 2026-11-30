<?php

namespace App\Modules\Auth\Services;

use InvalidArgumentException;

class PasswordEncoder
{
    public function encode(string $password): string
    {
        if (strlen($password) > 72) {
            throw new InvalidArgumentException('password cannot be more than 72 bytes');
        }
        if (str_contains($password, "\0")) {
            return BcryptBinary::hash($password, BcryptBinary::salt());
        }

        // QUIRK-NEW: SecurityConfig.java:35-38 uses BCryptPasswordEncoder;
        // BCryptPasswordEncoder.java:41-100,106-108 (7.0.3) defaults to $2a$, cost 10.
        return '$2a$'.substr(password_hash($password, PASSWORD_BCRYPT, ['cost' => 10]), 4);
    }

    public function matches(string $password, ?string $encoded): bool
    {
        // QUIRK-NEW: AbstractValidatingPasswordEncoder.java:34-39 (7.0.3) rejects
        // empty matching input although encoding an empty password succeeds.
        if ($password === '' || $encoded === null || ! preg_match('~\A\$2[ayb]?\$(\d\d)\$[./0-9A-Za-z]{53}\z~', $encoded, $match)) {
            return false;
        }
        $rounds = (int) $match[1];
        // QUIRK-NEW: BCrypt.java:513-515,616-625 (7.0.3) propagates invalid rounds.
        if ($rounds !== 0 && ($rounds < 4 || $rounds > 31)) {
            throw new InvalidArgumentException('Bad number of rounds');
        }
        // QUIRK-NEW: BCrypt.java:603-625 (7.0.3) enforces 72 bytes on encode only;
        // checkpw still accepts NUL, legacy $2$ and the 00-round compatibility salt.
        if ($rounds === 0 || str_contains($password, "\0") || str_starts_with($encoded, '$2$')) {
            return hash_equals($encoded, BcryptBinary::hash($password, $encoded));
        }

        return password_verify($password, $encoded);
    }
}
