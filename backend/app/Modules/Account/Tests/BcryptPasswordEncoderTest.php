<?php

namespace App\Modules\Account\Tests;

use App\Modules\Account\Services\BcryptPasswordEncoder;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class BcryptPasswordEncoderTest extends TestCase
{
    /** Known-answer BCrypt vectors with a fixed 16-byte salt. */
    public static function knownHashes(): array
    {
        return [
            ['50617373776f726431', '$2a$10$WUHhXETkX0fnYkrqZU3ta.DUUmBN6N16gms6ScgEYj8OppX9nnaQO'],
            ['41626364656667310078', '$2a$10$WUHhXETkX0fnYkrqZU3ta.1/.sHy/LScowZu1re73EuAOodabhfuq'],
            ['004162636465666731', '$2a$10$WUHhXETkX0fnYkrqZU3ta.std9YGbV474P7Z9UxyF9vcOMeTA7Lb6'],
            ['416263646566673100', '$2a$10$WUHhXETkX0fnYkrqZU3ta.YLUiOIwINb3q1C/yT4B52woJc9E/Rt6'],
            ['4162630064656667310078', '$2a$10$WUHhXETkX0fnYkrqZU3ta.3NWDlZ7IuIuGmK/crtttYDyiW2DWt1W'],
            ['4162636465666731c49100f09f9880', '$2a$10$WUHhXETkX0fnYkrqZU3ta.KqioQULsZKhvEFIBY5xUfL06RGmi25q'],
            ['416263646566673178787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878', '$2a$10$WUHhXETkX0fnYkrqZU3ta.nEgB2XgVxrnUlOwsRqlla2.4kVt/ZnC'],
            ['416263646566673178787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787878787800', '$2a$10$WUHhXETkX0fnYkrqZU3ta.Tw.KrQTslwUbuV/Npx0H5c9yzkP8UAq'],
        ];
    }

    #[DataProvider('knownHashes')]
    public function test_hash_matches_known_hash_vectors(string $hexPassword, string $expected): void
    {
        $encoder = new class extends BcryptPasswordEncoder
        {
            protected function randomSalt(): string
            {
                return 'abcdefghijklmnop';
            }
        };
        $this->assertSame($expected, $encoder->encode(hex2bin($hexPassword)));
    }

    public static function overlongPasswords(): array
    {
        return [['Abcdefg1'.str_repeat('x', 65)], ['Abcdefg1'.str_repeat('đ', 33)]];
    }

    #[DataProvider('overlongPasswords')]
    public function test_more_than_72_utf8_bytes_uses_expected_encoder_error(string $password): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('password cannot be more than 72 bytes');
        (new BcryptPasswordEncoder)->encode($password);
    }

    public function test_each_encoding_uses_a_new_random_salt(): void
    {
        $encoder = new BcryptPasswordEncoder;
        $this->assertNotSame($encoder->encode("Abcdefg1\0x"), $encoder->encode("Abcdefg1\0x"));
    }
}
