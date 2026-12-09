<?php

namespace App\Modules\Auth\Tests;

use App\Modules\Auth\Services\GoogleIdTokenVerifier;
use Firebase\JWT\JWT;
use Google\AccessToken\Verify;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Promise\Create;
use GuzzleHttp\Psr7\Response;
use InvalidArgumentException;
use Mockery;
use Mockery\MockInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class GoogleIdTokenVerifierTest extends TestCase
{
    private static string $privateKey = '';

    private static array $jwk;

    public static function setUpBeforeClass(): void
    {
        parent::setUpBeforeClass();
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, self::$privateKey);
        $details = openssl_pkey_get_details($key);
        self::$jwk = ['kid' => 'auth-fixture-key', 'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig',
            'n' => JWT::urlsafeB64Encode($details['rsa']['n']), 'e' => JWT::urlsafeB64Encode($details['rsa']['e'])];
    }

    private function verifier(): GoogleIdTokenVerifier
    {
        config(['google.client-id' => 'auth-test-client']);
        $handler = new MockHandler([new Response(200, ['Cache-Control' => 'max-age=3600'], json_encode(['keys' => [self::$jwk]]))]);

        return new GoogleIdTokenVerifier(new Client(['handler' => HandlerStack::create($handler)]));
    }

    private function token(array $claims = [], ?string $kid = 'auth-fixture-key', array $omit = []): string
    {
        $payload = array_replace(['iss' => 'https://accounts.google.com', 'aud' => 'auth-test-client',
            'sub' => 'google-fixture-id', 'email' => 'google@example.test', 'iat' => time(), 'exp' => time() + 3600], $claims);
        foreach ($omit as $field) {
            unset($payload[$field]);
        }

        return JWT::encode($payload, self::$privateKey, 'RS256', $kid);
    }

    public function test_sdk_verifies_signature_google_issuer_and_configured_audience_without_network(): void
    {
        $payload = $this->verifier()->verify($this->token());
        $this->assertSame('google-fixture-id', $payload['sub']);
        $this->assertSame('google@example.test', $payload['email']);
        $this->assertNull($this->verifier()->verify($this->token(['aud' => 'another-client'])));
        $this->assertNull($this->verifier()->verify($this->token(['iss' => 'https://untrusted.example'])));
        $this->assertNull($this->verifier()->verify($this->token(['aud' => ['another-client', 'auth-test-client']])));
        $this->assertNotNull($this->verifier()->verify($this->token(['aud' => ['auth-test-client']])));
        $this->assertNotNull($this->verifier()->verify($this->token(['iss' => 'accounts.google.com'])));
        // Google Java does not impose a separate email_verified rule here.
        $this->assertNotNull($this->verifier()->verify($this->token(['email_verified' => false])));
    }

    public function test_clock_skew_matches_java_and_does_not_change_shared_jwt_validation(): void
    {
        $previous = JWT::$leeway;
        try {
            JWT::$leeway = 0;
            $this->assertNotNull($this->verifier()->verify($this->token(['exp' => time() - 100])));
            $this->assertNull($this->verifier()->verify($this->token(['exp' => time() - 600])));
            $this->assertNotNull($this->verifier()->verify($this->token(['iat' => time() + 100])));
            $this->assertNull($this->verifier()->verify($this->token(['iat' => time() + 600])));
            $this->assertNotNull($this->verifier()->verify($this->token(['nbf' => time() + 86400])));
            $this->assertNotNull($this->verifier()->verify($this->token(['iat' => null])));
            $this->assertNull($this->verifier()->verify($this->token(['exp' => null])));
            $this->assertSame(0, JWT::$leeway);
        } finally {
            JWT::$leeway = $previous;
        }
    }

    public function test_shared_jwt_state_is_unchanged_even_during_google_key_fetch(): void
    {
        config(['google.client-id' => 'auth-test-client']);
        $leeway = JWT::$leeway;
        $timestamp = JWT::$timestamp;
        $handler = function () use ($leeway, $timestamp) {
            $this->assertSame($leeway, JWT::$leeway);
            $this->assertSame($timestamp, JWT::$timestamp);

            return Create::promiseFor(new Response(200, ['Cache-Control' => 'max-age=3600'], json_encode(['keys' => [self::$jwk]])));
        };
        $verifier = new GoogleIdTokenVerifier(new Client(['handler' => $handler]));
        $this->assertNotNull($verifier->verify($this->token()));
        // Cached trusted keys may be reused; the token is still verified each time.
        $this->assertNotNull($verifier->verify($this->token([], 'unrecognized-kid')));
        $this->assertNotNull($verifier->verify($this->token([], null)));
    }

    #[DataProvider('requiredClaims')]
    public function test_missing_time_claims_and_explicit_null_audience_keep_java_provider_error(array $claims, array $omit, string $message): void
    {
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage($message);
        $this->verifier()->verify($this->token($claims, omit: $omit));
    }

    public static function requiredClaims(): iterable
    {
        yield [[], ['exp'], 'getExpirationTimeSeconds()'];
        yield [[], ['iat'], 'getIssuedAtTimeSeconds()'];
        yield [['aud' => null], [], 'cannot be cast to class java.util.List'];
    }

    public function test_bad_signature_is_rejected(): void
    {
        foreach ([[], ['nbf' => time() + 86400], ['exp' => time() - 100]] as $claims) {
            [$header, $body, $signature] = explode('.', $this->token($claims));
            $signature[0] = $signature[0] === 'A' ? 'B' : 'A';
            $this->assertNull($this->verifier()->verify($header.'.'.$body.'.'.$signature));
        }
    }

    public function test_google_sdk_rejection_is_honored_instead_of_returning_a_locally_decoded_payload(): void
    {
        config(['google.client-id' => 'auth-test-client']);
        $token = $this->token();
        /** @var Verify&MockInterface $sdk */
        $sdk = Mockery::mock(Verify::class);
        $sdk->shouldReceive('verifyIdToken')->once()->with($token)->andReturnFalse();
        $handler = new MockHandler([new Response(200, [], json_encode(['keys' => [self::$jwk]]))]);
        $verifier = new class(new Client(['handler' => HandlerStack::create($handler)]), $sdk) extends GoogleIdTokenVerifier
        {
            public function __construct(Client $http, private Verify $sdk)
            {
                parent::__construct($http);
            }

            protected function sdkVerifier(array $key): Verify
            {
                return $this->sdk;
            }
        };
        $this->assertNull($verifier->verify($token));
    }

    public function test_rotated_google_keys_try_the_next_sdk_candidate_after_signature_failure(): void
    {
        config(['google.client-id' => 'auth-test-client']);
        $other = openssl_pkey_get_details(openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]));
        $wrong = array_replace(self::$jwk, ['kid' => 'old-google-key',
            'n' => JWT::urlsafeB64Encode($other['rsa']['n']), 'e' => JWT::urlsafeB64Encode($other['rsa']['e'])]);
        $handler = new MockHandler([new Response(200, ['Cache-Control' => 'max-age=3600'], json_encode(['keys' => [$wrong, self::$jwk]]))]);
        $verifier = new GoogleIdTokenVerifier(new Client(['handler' => HandlerStack::create($handler)]));
        $this->assertSame('google-fixture-id', $verifier->verify($this->token([], 'unknown-kid'))['sub']);
    }

    #[DataProvider('malformedSegments')]
    public function test_java_segment_precondition_has_a_null_provider_message(string $token): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('null');
        $this->verifier()->verify($token);
    }

    public static function malformedSegments(): iterable
    {
        yield ['broken'];
        yield ['eyJhbGciOiJSUzI1NiJ9.e30'];
        yield ['eyJhbGciOiJSUzI1NiJ9.e30.signature.extra'];
    }
}
