<?php

namespace App\Shared\Support;

use App\Shared\Exceptions\BusinessException;

final class Sepay
{
    public static function resolveSecret(?string $secretKeyHeader, ?string $authorizationHeader): ?string
    {
        if (self::isBlank($secretKeyHeader) && ! self::isBlank($authorizationHeader)) {
            // QUIRK-NEW: Only the exact case-sensitive Apikey prefix is removed; Bearer is kept.
            return self::trim(str_starts_with($authorizationHeader, 'Apikey ')
                ? substr($authorizationHeader, 7) : $authorizationHeader);
        }

        return $secretKeyHeader;
    }

    public static function validateSepaySecret(?string $secretKey): void
    {
        $configured = self::webhookSecret();
        if (self::isBlank($configured)) {
            throw new BusinessException('SePay webhook secret is not configured');
        }
        if ($secretKey === null || hash_equals($configured, $secretKey) === false) {
            throw new BusinessException('Invalid SePay webhook secret');
        }
    }

    private static function webhookSecret(): ?string
    {
        $sandbox = config('sepay.webhook-secret');
        if (config('sepay.mode') !== 'live') {
            return $sandbox;
        }
        $live = config('sepay.live-webhook-secret');

        return self::isBlank($live) || $live === $sandbox ? null : $live;
    }

    public static function validateIncomingTransfer(?array $request, string $context = 'appointments'): void
    {
        if ($request === null) {
            throw new BusinessException('SePay webhook payload must not be null');
        }
        // QUIRK-NEW: Java equalsIgnoreCase also accepts dotted and dotless I.
        if (! in_array(strtolower($request['transferType'] ?? ''), ['in', 'İn', 'ın'], true)) {
            throw new BusinessException('Only incoming transfers can confirm '.$context);
        }
        $account = config('sepay.account-number');
        $mode = config('sepay.mode');
        if (self::isBlank($mode) === false) {
            $payment = self::paymentConfig();
            if ($payment['mode'] === 'disabled') {
                throw new BusinessException('SePay payment configuration is disabled or invalid');
            }
            if ($mode === 'live') {
                if (($request['gateway'] ?? null) !== 'BIDV'
                    || $account !== ($request['accountNumber'] ?? null)
                    || $payment['account'] !== ($request['subAccount'] ?? null)) {
                    throw new BusinessException('Webhook bank or virtual account does not match configured SePay account');
                }
                if (is_int($request['id'] ?? null) === false || $request['id'] <= 0) {
                    throw new BusinessException('SePay transaction ID is required');
                }
            }
        }
        if (! self::isBlank($account) && $account !== ($request['accountNumber'] ?? null)) {
            throw new BusinessException('Webhook account number does not match configured SePay account');
        }
        if (($request['transferAmount'] ?? 0) <= 0) {
            throw new BusinessException('Webhook transfer amount must be greater than zero');
        }
    }

    /**
     * Public QR configuration: never expose the live primary bank account or webhook secret.
     * Without explicit configuration, online QR payments fail closed.
     */
    public static function paymentConfig(): array
    {
        $disabled = ['mode' => 'disabled', 'bank' => null, 'account' => null];
        $mode = config('sepay.mode');
        $bank = config('sepay.bank');
        $account = config('sepay.account-number');
        $va = config('sepay.virtual-account');
        if (self::isBlank(self::webhookSecret())) {
            return $disabled;
        }
        if ($mode === 'sandbox' && $bank === 'MB' && $account === '0000000001' && self::isBlank($va)) {
            return ['mode' => 'sandbox', 'bank' => 'MB', 'account' => '0000000001'];
        }
        if ($mode === 'live' && $bank === 'BIDV'
            && is_string($account) && preg_match('/^[0-9]+$/D', $account)
            && $account !== '0000000001'
            && is_string($va) && preg_match('/^96247[A-Z0-9]{1,14}$/D', $va)) {
            return ['mode' => 'live', 'bank' => 'BIDV', 'account' => $va];
        }

        return $disabled;
    }

    public static function receivingAccount(array $request): ?string
    {
        return config('sepay.mode') === 'live' ? ($request['subAccount'] ?? null) : ($request['accountNumber'] ?? null);
    }

    public static function isBlank(?string $value): bool
    {
        return $value === null || preg_match('/^[\x09-\x0d\x1c-\x20\x{1680}\x{2000}-\x{2006}\x{2008}-\x{200a}\x{2028}\x{2029}\x{205f}\x{3000}]*$/uD', $value) === 1;
    }

    public static function trim(string $value): string
    {
        return trim($value, "\x00..\x20");
    }
}
