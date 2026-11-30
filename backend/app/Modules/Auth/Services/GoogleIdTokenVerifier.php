<?php

namespace App\Modules\Auth\Services;

use Firebase\JWT\JWT;
use Google\AccessToken\Verify;
use GuzzleHttp\Client;
use InvalidArgumentException;
use RuntimeException;
use stdClass;
use UnexpectedValueException;

class GoogleIdTokenVerifier
{
    private array $keys = [];

    private int $keysExpireAt = 0;

    public function __construct(private Client $http) {}

    public function verify(string $token): ?array
    {
        // QUIRK-NEW: JsonWebSignature.java:541-557 (1.45.2), Parser.parse(), uses checkArgument
        // without a message for malformed segments/algorithm; Java reports literal null.
        if (substr_count($token, '.') !== 2) {
            throw new InvalidArgumentException('null');
        }
        [$headerPart, $bodyPart] = explode('.', $token);
        if ($headerPart === '' || $bodyPart === '') {
            throw new InvalidArgumentException('no JSON input found');
        }
        $header = JWT::jsonDecode(JWT::urlsafeB64Decode($headerPart));
        $payload = JWT::jsonDecode(JWT::urlsafeB64Decode($bodyPart));
        if (! $header instanceof stdClass || ! isset($header->alg) || ! $payload instanceof stdClass) {
            throw new InvalidArgumentException('null');
        }
        // QUIRK-NEW: IdTokenVerifier.java:311-315 (1.36.0) checks issuer/audience/time,
        // without an extra email_verified gate; AuthServiceImpl.java:151-184 uses that payload.
        if (! in_array($payload->iss ?? null, ['accounts.google.com', 'https://accounts.google.com'], true)) {
            return null;
        }
        if (property_exists($payload, 'aud') && $payload->aud === null) {
            // QUIRK-NEW: JsonWebToken.java:265-273 (1.45.2) casts Gson's
            // explicit-null Object sentinel to List; missing aud instead returns false.
            throw new RuntimeException("class java.lang.Object cannot be cast to class java.util.List (java.lang.Object and java.util.List are in module java.base of loader 'bootstrap')");
        }
        $audiences = (array) ($payload->aud ?? []);
        // QUIRK-NEW: IdToken.java:91-96 (1.36.0) uses configuredAudience.containsAll(tokenAudience),
        // not an intersection check. A token containing another client is rejected.
        if ($audiences === []) {
            return null;
        }
        foreach ($audiences as $audience) {
            if ($audience !== (string) config('google.client-id')) {
                return null;
            }
        }
        // QUIRK-NEW: IdToken.java:125-144 (1.36.0) unboxes missing Long claims;
        // JsonParser.java:870-883 and Data.java:77 (1.45.2) map explicit null to Long(0).
        $now = (int) floor(microtime(true) * 1000);
        foreach (['exp' => 'Expiration', 'iat' => 'IssuedAt'] as $claim => $getter) {
            if (! property_exists($payload, $claim)) {
                throw new RuntimeException('Cannot invoke "java.lang.Long.longValue()" because the return value of "com.google.api.client.auth.openidconnect.IdToken$Payload.get'.$getter.'TimeSeconds()" is null');
            }
            $value = $payload->{$claim} ?? 0;
            if (($claim === 'exp' && $now > ($value + 300) * 1000) || ($claim === 'iat' && $now < ($value - 300) * 1000)) {
                return null;
            }
        }
        if ($header->alg !== 'RS256') {
            return null;
        }
        // QUIRK-NEW: GoogleIdTokenVerifier.java:163-176 (2.7.2), verify(GoogleIdToken), tries
        // all trusted keys. Use the Google PHP SDK's public JWT/cache injection hooks
        // for that policy; the SDK still validates the original signed token and issuer.
        foreach ($this->googleKeys() as $key) {
            if (($key['kty'] ?? null) !== 'RSA' || ($key['alg'] ?? 'RS256') !== 'RS256') {
                continue;
            }
            // Java's audience containsAll check above also supports list-valued aud;
            // the SDK's optional scalar audience argument would reject a valid Java list.
            $verified = $this->sdkVerifier($key)->verifyIdToken($token);
            if ($verified !== false) {
                return $verified;
            }
        }

        return null;
    }

    protected function sdkVerifier(array $key): Verify
    {
        // Supplying JWT explicitly also avoids the SDK default's global leeway mutation.
        return new Verify($this->http, new GoogleKeyCache($key), new JavaGoogleJwt);
    }

    private function googleKeys(): array
    {
        if ($this->keys === [] || time() >= $this->keysExpireAt) {
            $response = $this->http->get(Verify::FEDERATED_SIGNON_CERT_URL, ['timeout' => 10, 'connect_timeout' => 5]);
            $jwks = json_decode((string) $response->getBody(), true, 512, JSON_THROW_ON_ERROR);
            if (! isset($jwks['keys']) || ! is_array($jwks['keys']) || $jwks['keys'] === []) {
                throw new UnexpectedValueException('Google JWK Set did not contain any keys');
            }
            $this->keys = $jwks['keys'];
            preg_match('/max-age=(\d+)/', $response->getHeaderLine('Cache-Control'), $match);
            $this->keysExpireAt = time() + (int) ($match[1] ?? 0);
        }

        return $this->keys;
    }
}
