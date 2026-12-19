<?php

namespace App\Modules\Payment\Services;

use App\Models\PaymentTransaction;
use App\Modules\Payment\Exceptions\RefundGatewayException;
use Brick\Math\BigDecimal;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class SepayRefundGateway
{
    public function resolveTransaction(PaymentTransaction $transaction, array $refund): string
    {
        if (trim($transaction->reference_code ?? '') === '') {
            throw new RefundGatewayException('Original bank reference is required for refund reconciliation', false);
        }
        $body = $this->send('GET', '/transactions', [
            'bank_account_id' => $refund['bankAccountId'], 'reference_number' => $transaction->reference_code,
            'transfer_type' => 'in', 'per_page' => 2,
        ]);
        $rows = $body['data'] ?? null;
        if ($rows === [] && ($body['meta']['pagination']['has_more'] ?? true) === false) {
            throw new RefundGatewayException('Original SePay transaction is not yet available for reconciliation', true);
        }
        // Refuse ambiguous or incomplete lookups. Webhook numeric IDs are not v2 UUIDs.
        if (! is_array($rows) || ! array_is_list($rows) || count($rows) !== 1
            || ($body['meta']['pagination']['has_more'] ?? true) !== false) {
            throw new RefundGatewayException('Original SePay transaction is missing or ambiguous', false);
        }
        $row = $rows[0];
        if (! is_array($row) || ! is_string($row['id'] ?? null) || ! Str::isUuid($row['id'])
            || ($row['bank_account_id'] ?? null) !== $refund['bankAccountId']
            || ($row['reference_number'] ?? null) !== $transaction->reference_code
            || ($row['account_number'] ?? null) !== $transaction->account_number
            || ($row['transfer_type'] ?? null) !== 'in'
            || ! $this->sameAmount($row['amount_in'] ?? null, $refund['amount'])) {
            throw new RefundGatewayException('Original SePay transaction does not match the received payment', false);
        }

        return $row['id'];
    }

    public function createRefund(array $refund): array
    {
        $body = $this->send('POST', '/transactions/'.rawurlencode($refund['providerTransactionId']).'/refund',
            ['refund_amount' => $refund['amount']], $refund['idempotencyKey']);

        return $this->refundResult($body, $refund);
    }

    public function getRefund(array $refund): array
    {
        $body = $this->send('GET', '/bank-accounts/'.rawurlencode($refund['bankAccountId'])
            .'/refunds/'.rawurlencode($refund['providerRefundId']));

        return $this->refundResult($body, $refund);
    }

    private function refundResult(array $body, array $refund): array
    {
        $data = $body['data'] ?? null;
        if (! is_array($data) || ! is_string($data['refund_id'] ?? null) || $data['refund_id'] === ''
            || ($data['transaction_id'] ?? null) !== $refund['providerTransactionId']
            || ($data['currency'] ?? null) !== 'VND'
            || ! $this->sameAmount($data['amount'] ?? null, $refund['amount'])
            || ! in_array($data['status'] ?? null, ['pending', 'succeeded', 'failed', 'rejected'], true)
            || (isset($refund['providerRefundId']) && $data['refund_id'] !== $refund['providerRefundId'])) {
            throw new RefundGatewayException('SePay refund response does not match the original refund request', false);
        }

        return ['providerRefundId' => $data['refund_id'], 'providerStatus' => $data['status']];
    }

    private function sameAmount(mixed $amount, int $expected): bool
    {
        return (is_int($amount) || (is_string($amount) && preg_match('/^[0-9]+$/D', $amount)))
            && BigDecimal::of($amount)->compareTo($expected) === 0;
    }

    private function send(string $method, string $path, array $data = [], ?string $key = null): array
    {
        $client = $this->client();
        if ($key !== null) {
            $client = $client->withHeaders(['X-Idempotency-Key' => $key]);
        }
        try {
            $response = $method === 'POST' ? $client->post($path, $data) : $client->get($path, $data);
        } catch (ConnectionException) {
            throw new RefundGatewayException('SePay refund connection timed out; reconcile using the same idempotency key', true);
        }
        if (! $response->successful()) {
            $code = $response->json('error_code');
            $code = is_string($code) && preg_match('/^[a-z0-9_]+$/D', $code) ? $code : 'http_'.$response->status();
            throw new RefundGatewayException('SePay refund: '.$code,
                $response->status() >= 500 || in_array($response->status(), [408, 429], true));
        }
        $body = $response->json();
        if (! is_array($body) || ($body['status'] ?? null) !== 'success') {
            throw new RefundGatewayException('Invalid SePay refund response', false);
        }

        return $body;
    }

    private function client(): PendingRequest
    {
        if (! config('sepay.refund.enabled') || trim((string) config('sepay.refund.api-token')) === '') {
            throw new RefundGatewayException('SePay refunds are disabled or not configured', false);
        }
        $base = rtrim((string) config('sepay.refund.api-base-url'), '/');
        if (parse_url($base, PHP_URL_SCHEME) !== 'https') {
            throw new RefundGatewayException('SePay refund API must use HTTPS', false);
        }

        return Http::baseUrl($base)->withToken(config('sepay.refund.api-token'))->acceptJson()->asJson()
            ->withoutRedirecting()->connectTimeout(3)->timeout(10);
    }
}
