<?php

namespace App\Modules\Payment\Requests;

use App\Shared\Http\Requests\BaseRequest;

class RecordMedicalRecordPaymentRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'receivedAmount' => ['type' => 'BigDecimal', 'constraints' => [
                ['name' => 'NotNull', 'message' => 'Received amount is required'],
                ['name' => 'DecimalMin', 'value' => '0.01', 'message' => 'Received amount must be greater than 0'],
            ]],
            'receiptNumber' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 100, 'message' => 'Receipt number must not exceed 100 characters'],
            ]],
            'note' => ['type' => 'String', 'constraints' => [
                ['name' => 'Size', 'max' => 500, 'message' => 'Note must not exceed 500 characters'],
            ]],
        ];
    }
}
