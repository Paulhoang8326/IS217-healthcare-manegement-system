<?php

namespace App\Shared\Support;

use App\Shared\Exceptions\BusinessException;
use Brick\Math\BigDecimal;
use Brick\Math\Exception\MathException;
use Illuminate\Support\Facades\Log;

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
                if (($request['transferAmount'] ?? null) !== null) {
                    self::validateLiveAmount((string) $request['transferAmount']);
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

    private static function validateLiveAmount(string $amount): void
    {
        // Bound the exponent before converting to a whole number of đồng.
        if (preg_match('/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?0*[0-9]{1,2})?$/D', $amount)) {
            try {
                $whole = BigDecimal::of($amount)->toBigInteger();
                if ($whole->isLessThanOrEqualTo('9999999999999')) {
                    return;
                }
            } catch (MathException) {
                // Fractional values cannot be stored as whole đồng.
            }
        }

        throw new BusinessException('Live SePay transfer amount must be a whole VND amount within range');
    }

    public static function liveReference(array $request): string
    {
        $references = [];
        // code is derived by SePay. The bank memo and description can repeat it.
        $pattern = '/(?<![\p{L}\p{N}\p{M}_])(?:APT-[A-Z0-9]{8}|APT([A-F0-9]{8})|(DK|MR-?|PR-?)([0-9]+))(?![\p{L}\p{N}\p{M}_])/u';
        foreach (['content', 'description', 'code'] as $field) {
            preg_match_all($pattern, strtoupper($request[$field] ?? ''), $matches, PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL);
            foreach ($matches as [$token, $compact, $prefix, $digits]) {
                $reference = match (true) {
                    $compact !== null => 'APT-'.$compact,
                    $prefix !== null => ($prefix === 'DK' ? 'DK' : rtrim($prefix, '-').'-').ltrim($digits, '0'),
                    default => $token,
                };
                if ($digits !== null && ! self::validReferenceId(ltrim($digits, '0'))) {
                    throw self::reconciliationRequired($request, 'invalid reference ID');
                }
                $references[$reference] = true;
            }
        }
        if (count($references) !== 1) {
            throw self::reconciliationRequired($request, $references === [] ? 'missing reference' : 'ambiguous reference');
        }

        return array_key_first($references);
    }

    private static function validReferenceId(string $digits): bool
    {
        return $digits !== '' && (strlen($digits) < 19 || (strlen($digits) === 19 && strcmp($digits, (string) PHP_INT_MAX) <= 0));
    }

    public static function reconciliationRequired(array $request, string $reason): BusinessException
    {
        Log::warning('Live SePay payment requires reconciliation', [
            'sepay_transaction_id' => $request['id'],
            'reason' => $reason,
        ]);

        return new BusinessException('Live SePay payment requires reconciliation: '.$reason);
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
