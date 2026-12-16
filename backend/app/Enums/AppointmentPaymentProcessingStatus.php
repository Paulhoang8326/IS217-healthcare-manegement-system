<?php

namespace App\Enums;

// Stored in payment_transaction.raw_data, not in the DB process_status column.
enum AppointmentPaymentProcessingStatus: string
{
    case RECEIVED = 'RECEIVED';
    case APPLIED = 'APPLIED';
    case PENDING_REFUND = 'PENDING_REFUND';
    case REFUNDED = 'REFUNDED';
}
