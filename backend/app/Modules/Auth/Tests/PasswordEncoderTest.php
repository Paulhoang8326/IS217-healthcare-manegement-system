<?php

namespace App\Modules\Auth\Tests;

use App\Modules\Auth\Services\BcryptBinary;
use App\Modules\Auth\Services\PasswordEncoder;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PasswordEncoderTest extends TestCase
{
    public function test_java_hash_is_accepted_and_php_hash_uses_java_version_and_strength(): void
    {
        $encoder = new PasswordEncoder;
        $javaHash = '$2a$10$ZOoIghLJIhJmqHJvtiAeFe3urlVBOdKrZNNVxVFdrAf15VndYtzjK';
        $this->assertTrue($encoder->matches('JavaPass123', $javaHash));
        $this->assertFalse($encoder->matches('wrong', $javaHash));
        $hash = $encoder->encode('JavaPass123');
        $this->assertStringStartsWith('$2a$10$', $hash);
        $this->assertTrue(password_verify('JavaPass123', $hash));
        $this->assertTrue($encoder->matches('JavaPass123', $hash));
        $this->assertNotSame($hash, $encoder->encode('JavaPass123'));
    }

    #[DataProvider('invalidHashes')]
    public function test_google_accounts_and_plaintext_seed_do_not_authenticate(?string $hash): void
    {
        $this->assertFalse((new PasswordEncoder)->matches('admin123', $hash));
    }

    public static function invalidHashes(): iterable
    {
        yield [null];
        yield [''];
        yield ['admin123'];
        yield ['not-a-bcrypt-hash'];
    }

    public function test_bcrypt_accepts_72_bytes_and_preserves_java_failure_above_that_limit(): void
    {
        $encoder = new PasswordEncoder;
        $password = str_repeat('ắ', 24);
        $this->assertSame(72, strlen($password));
        $this->assertTrue($encoder->matches($password, $encoder->encode($password)));
        $this->assertTrue($encoder->matches($password.'extra', $encoder->encode($password)));
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('password cannot be more than 72 bytes');
        $encoder->encode($password.'A');
    }

    public function test_binary_password_matches_real_java_hash_without_truncating_at_nul(): void
    {
        $encoder = new PasswordEncoder;
        $javaHash = '$2a$10$25TNVbZsWjb/2fY6SMrlMOasMp2lsTcpUrTrheGY340De9GvGEOC6';
        $this->assertTrue($encoder->matches("Abc123\0tail", $javaHash));
        $this->assertFalse($encoder->matches('Abc123', $javaHash));
        $this->assertFalse($encoder->matches("Abc123\0other", $javaHash));
        $hash = $encoder->encode("Abc123\0tail");
        $this->assertStringStartsWith('$2a$10$', $hash);
        $this->assertTrue($encoder->matches("Abc123\0tail", $hash));
    }

    public function test_binary_engine_matches_native_bcrypt_for_ascii_unicode_and_72_byte_keys(): void
    {
        foreach (['JavaPass123', 'MậtKhẩu123', str_repeat('ắ', 24)] as $password) {
            $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 4]);
            $this->assertSame($hash, BcryptBinary::hash($password, $hash));
        }
    }

    public function test_empty_password_is_nonmatching_like_java_encoder(): void
    {
        $encoder = new PasswordEncoder;
        $this->assertFalse($encoder->matches('', $encoder->encode('')));
    }

    #[DataProvider('malformedRounds')]
    public function test_malformed_hash_rounds_keep_java_illegal_argument_error(string $password, string $hash): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('Bad number of rounds');
        (new PasswordEncoder)->matches($password, $hash);
    }

    public static function malformedRounds(): iterable
    {
        $tail = 'ZOoIghLJIhJmqHJvtiAeFe3urlVBOdKrZNNVxVFdrAf15VndYtzjK';
        yield 'native and rounds 03' => ['JavaPass123', '$2a$03$'.$tail];
        yield 'native and rounds 32' => ['JavaPass123', '$2a$32$'.$tail];
        yield 'NUL and rounds 03' => ["JavaPass123\0tail", '$2a$03$'.$tail];
        yield 'NUL and rounds 32' => ["JavaPass123\0tail", '$2a$32$'.$tail];
        yield 'legacy and rounds 03' => ['JavaPass123', '$2$03$'.$tail];
        yield 'legacy and rounds 32' => ['JavaPass123', '$2$32$'.$tail];
    }
}
