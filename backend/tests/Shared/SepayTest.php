<?php

namespace Tests\Shared;

use App\Shared\Exceptions\BusinessException;
use App\Shared\Support\Sepay;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SepayTest extends TestCase
{
    #[DataProvider('liveReferenceCases')]
    public function test_live_reference_normalizes_only_supported_complete_tokens(array $payload, ?string $expected): void
    {
        if ($expected === null) {
            $this->expectException(BusinessException::class);
        }
        $this->assertSame($expected, Sepay::liveReference(['id' => 44001] + $payload));
    }

    public static function liveReferenceCases(): iterable
    {
        yield 'appointment original' => [['content' => 'APT-AB12CD34'], 'APT-AB12CD34'];
        yield 'appointment compact' => [['content' => 'APTAB12CD34'], 'APT-AB12CD34'];
        yield 'legacy appointment' => [['content' => 'DK0012'], 'DK12'];
        yield 'medical record original' => [['content' => 'MR-123'], 'MR-123'];
        yield 'medical record compact' => [['content' => 'MR123'], 'MR-123'];
        yield 'medical record repeated' => [['content' => 'MR123', 'description' => 'MR-00123'], 'MR-123'];
        yield 'prescription original' => [['content' => 'PR-789'], 'PR-789'];
        yield 'prescription compact' => [['content' => 'PR789'], 'PR-789'];
        yield 'prescription repeated' => [['content' => 'PR789', 'code' => 'PR-789'], 'PR-789'];
        yield 'cross-type ambiguity' => [['content' => 'MR123 PR-789'], null];
        yield 'same-type ambiguity' => [['content' => 'MR123', 'code' => 'MR-124'], null];
        yield 'embedded token' => [['content' => 'XMR123'], null];
        yield 'invalid suffix' => [['content' => 'PR789X'], null];
        yield 'zero ID' => [['content' => 'MR000'], null];
        yield 'overflow ID' => [['content' => 'PR9223372036854775808'], null];
    }

    #[DataProvider('headers')]
    public function test_header_resolution_matches_all_three_java_webhooks(?string $header, ?string $authorization, ?string $expected): void
    {
        $this->assertSame($expected, Sepay::resolveSecret($header, $authorization));
    }

    public static function headers(): iterable
    {
        yield [null, null, null];
        yield ['', null, ''];
        yield ['secret', 'Apikey ignored', 'secret'];
        yield [' secret ', 'Apikey ignored', ' secret '];
        yield [null, 'Apikey secret ', 'secret'];
        yield [' ', ' secret ', 'secret'];
        yield [null, 'apikey secret', 'apikey secret'];
        yield [null, 'Bearer secret', 'Bearer secret'];
        yield [null, ' Apikey secret ', 'Apikey secret'];
        yield [null, 'Apikey ', ''];
        yield ["\u{2003}", 'Apikey secret', 'secret'];
        yield ["\u{00a0}", 'Apikey secret', "\u{00a0}"];
    }

    #[DataProvider('secrets')]
    public function test_secret_comparison_is_exact(?string $configured, ?string $actual, ?string $error): void
    {
        config(['sepay.webhook-secret' => $configured]);
        if ($error !== null) {
            $this->expectException(BusinessException::class);
            $this->expectExceptionMessage($error);
        }
        Sepay::validateSepaySecret($actual);
        $this->addToAssertionCount(1);
    }

    public static function secrets(): iterable
    {
        yield [null, null, 'SePay webhook secret is not configured'];
        yield ["\u{2003}", 'secret', 'SePay webhook secret is not configured'];
        yield ['secret', null, 'Invalid SePay webhook secret'];
        yield ['secret', 'SECRET', 'Invalid SePay webhook secret'];
        yield ['secret', ' secret ', 'Invalid SePay webhook secret'];
        yield ['secret', 'secret', null];
        yield [' secret ', ' secret ', null];
    }

    #[DataProvider('transfers')]
    public function test_transfer_checks_preserve_java_order_and_messages(?array $request, ?string $account, string $context, ?string $error): void
    {
        config(['sepay.account-number' => $account]);
        if ($error !== null) {
            $this->expectException(BusinessException::class);
            $this->expectExceptionMessage($error);
        }
        Sepay::validateIncomingTransfer($request, $context);
        $this->addToAssertionCount(1);
    }

    public function test_live_qr_config_does_not_expose_primary_account_or_secret(): void
    {
        config([
            'sepay.mode' => 'live',
            'sepay.bank' => 'BIDV',
            'sepay.account-number' => '1234567890',
            'sepay.virtual-account' => '96247EXAMPLE',
            'sepay.webhook-secret' => 'test-only',
            'sepay.live-webhook-secret' => 'live-test-only',
        ]);
        $this->assertSame(['mode' => 'live', 'bank' => 'BIDV', 'account' => '96247EXAMPLE'], Sepay::paymentConfig());
        config(['sepay.account-number' => null]);
        $this->assertSame(['mode' => 'disabled', 'bank' => null, 'account' => null], Sepay::paymentConfig());
    }

    public function test_live_mode_rejects_sandbox_secret(): void
    {
        config(['sepay.mode' => 'live', 'sepay.webhook-secret' => 'sandbox-test',
            'sepay.live-webhook-secret' => 'live-test']);
        Sepay::validateSepaySecret('live-test');
        $this->expectException(BusinessException::class);
        Sepay::validateSepaySecret('sandbox-test');
    }

    #[DataProvider('liveTransfers')]
    public function test_live_requires_exact_bank_primary_account_va_and_id(array $override, ?string $error): void
    {
        config([
            'sepay.mode' => 'live',
            'sepay.bank' => 'BIDV',
            'sepay.account-number' => '1234567890',
            'sepay.virtual-account' => '96247EXAMPLE',
            'sepay.webhook-secret' => 'test-only',
            'sepay.live-webhook-secret' => 'live-test-only',
        ]);
        $payload = array_replace(['id' => 123, 'gateway' => 'BIDV', 'accountNumber' => '1234567890',
            'subAccount' => '96247EXAMPLE', 'transferType' => 'in', 'transferAmount' => 1000], $override);
        if ($error !== null) {
            $this->expectException(BusinessException::class);
            $this->expectExceptionMessage($error);
        }
        Sepay::validateIncomingTransfer($payload);
        $this->assertSame('96247EXAMPLE', Sepay::receivingAccount($payload));
    }

    public static function liveTransfers(): iterable
    {
        $mismatch = 'Webhook bank or virtual account does not match configured SePay account';
        yield [[], null];
        yield [['gateway' => 'MBBank'], $mismatch];
        yield [['accountNumber' => '9999999999'], $mismatch];
        yield [['subAccount' => ''], $mismatch];
        yield [['subAccount' => '96247OTHER'], $mismatch];
        yield [['id' => null], 'SePay transaction ID is required'];
        yield [['transferType' => 'out'], 'Only incoming transfers can confirm appointments'];
        yield [['transferAmount' => 0], 'Webhook transfer amount must be greater than zero'];
    }

    public function test_explicit_sandbox_only_publishes_synthetic_account(): void
    {
        config(['sepay.mode' => 'sandbox', 'sepay.bank' => 'MB', 'sepay.account-number' => '0000000001',
            'sepay.virtual-account' => null, 'sepay.webhook-secret' => 'test-only']);
        $this->assertSame(['mode' => 'sandbox', 'bank' => 'MB', 'account' => '0000000001'], Sepay::paymentConfig());
        config(['sepay.account-number' => '1234567890']);
        $this->assertSame('disabled', Sepay::paymentConfig()['mode']);
    }

    public static function transfers(): iterable
    {
        yield [null, null, 'appointments', 'SePay webhook payload must not be null'];
        yield [[], '123', 'appointments', 'Only incoming transfers can confirm appointments'];
        yield [['transferType' => 'out'], '123', 'payments', 'Only incoming transfers can confirm payments'];
        yield [['transferType' => ' in'], null, 'appointments', 'Only incoming transfers can confirm appointments'];
        yield [['transferType' => 'in'], '123', 'appointments', 'Webhook account number does not match configured SePay account'];
        yield [['transferType' => 'in', 'accountNumber' => '123 '], '123', 'payments', 'Webhook account number does not match configured SePay account'];
        yield [['transferType' => 'in', 'transferAmount' => 0], null, 'appointments', 'Webhook transfer amount must be greater than zero'];
        yield [['transferType' => 'in', 'transferAmount' => -1], '', 'payments', 'Webhook transfer amount must be greater than zero'];
        yield [['transferType' => 'IN', 'transferAmount' => 1], null, 'appointments', null];
        yield [['transferType' => "\u{0130}N", 'transferAmount' => 1], null, 'appointments', null];
        yield [['transferType' => "\u{0131}n", 'transferAmount' => 1], null, 'payments', null];
        yield [['transferType' => 'in', 'transferAmount' => PHP_INT_MAX, 'accountNumber' => '123'], '123', 'payments', null];
    }
}
