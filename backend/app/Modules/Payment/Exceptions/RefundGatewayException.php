<?php

namespace App\Modules\Payment\Exceptions;

use RuntimeException;

class RefundGatewayException extends RuntimeException
{
    public function __construct(string $message, public readonly bool $retryable)
    {
        parent::__construct($message);
    }
}
