<?php

return [
    'webhook-secret' => env('SEPAY_WEBHOOK_SECRET'),
    'live-webhook-secret' => env('SEPAY_LIVE_WEBHOOK_SECRET'),
    'account-number' => env('SEPAY_ACCOUNT_NUMBER'),
    'mode' => env('SEPAY_MODE'),
    'bank' => env('SEPAY_BANK'),
    'virtual-account' => env('SEPAY_VIRTUAL_ACCOUNT'),
    'refund' => [
        // Off by default. Tests use Http::fake and never enable live transfers.
        'enabled' => (bool) env('SEPAY_REFUND_ENABLED', false),
        'automatic' => (bool) env('SEPAY_REFUND_AUTOMATIC', false),
        'api-base-url' => env('SEPAY_REFUND_API_BASE_URL') ?: 'https://userapi.sepay.vn/v2',
        'api-token' => env('SEPAY_REFUND_API_TOKEN'),
        'bank-account-id' => env('SEPAY_REFUND_BANK_ACCOUNT_ID'),
        'queue-connection' => env('SEPAY_REFUND_QUEUE_CONNECTION') ?: 'database',
        'queue' => 'refunds',
        'retry-seconds' => 60,
        'lease-seconds' => 60,
    ],
];
