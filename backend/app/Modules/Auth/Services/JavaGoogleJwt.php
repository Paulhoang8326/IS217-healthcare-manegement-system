<?php

namespace App\Modules\Auth\Services;

use Firebase\JWT\BeforeValidException;
use Firebase\JWT\ExpiredException;
use Firebase\JWT\JWT;
use stdClass;

/** JWT dependency supported by Google\AccessToken\Verify, scoped to its trusted key cache. */
final class JavaGoogleJwt extends JWT
{
    public const KEY_ID = 'java-google-candidate';

    public static function decode(string $jwt, #[\SensitiveParameter] $keyOrKeyArray, ?stdClass &$headers = null): stdClass
    {
        // QUIRK-NEW: GoogleIdTokenVerifier.java:163-176 (2.7.2), verify(GoogleIdToken), tries
        // each Google public key irrespective of the token kid. The SDK supplies this
        // candidate through its own CachedKeySet; never use a token-provided key or URL.
        $key = $keyOrKeyArray[self::KEY_ID];
        try {
            return parent::decode($jwt, $key, $headers);
        } catch (BeforeValidException|ExpiredException $exception) {
            // QUIRK-NEW: IdToken.java:110-144 (1.36.0) checks exp/iat with 300s
            // skew and ignores nbf. Firebase attaches payload only AFTER verifying RSA.
            // Never catch a signature error or change JWT::$leeway/$timestamp globally.
            $payload = $exception->getPayload();
            $now = (int) floor(microtime(true) * 1000);
            if ($now > (($payload->exp ?? 0) + 300) * 1000 || $now < (($payload->iat ?? PHP_INT_MAX) - 300) * 1000) {
                throw $exception;
            }

            return $payload;
        }
    }
}
