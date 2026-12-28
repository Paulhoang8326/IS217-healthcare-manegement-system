// Laravel's LocalDateTime has no offset. The clinic uses Vietnam time.
export function paymentDeadline(value?: string | null) {
  if (!value) return NaN;
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : value + '+07:00');
}

export function watchPaymentExpiry(onExpire: () => void) {
  let expiresAt = Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function check() {
    if (Date.now() >= expiresAt) onExpire();
  }
  return {
    check,
    update(value?: string | null) {
      const time = paymentDeadline(value);
      if (!Number.isFinite(time)) return 'unavailable';
      // A stale poll must never extend an existing reservation.
      if (time < expiresAt) {
        expiresAt = time;
        clearTimeout(timer);
        if (time > Date.now()) timer = setTimeout(check, time - Date.now());
      }
      return Date.now() >= expiresAt ? 'verifying' : 'waiting';
    },
    stop() { clearTimeout(timer); },
  };
}

export function paymentView(data: {
  status: string;
  paymentStatus?: string;
  paymentProcessingStatus?: string;
  paymentExpired?: boolean;
  awaitingDelayedWebhook?: boolean;
}) {
  const { status, paymentStatus, paymentProcessingStatus } = data;
  if (paymentProcessingStatus === 'REFUNDED') return 'refunded';
  if (paymentProcessingStatus === 'PENDING_REFUND') return 'refund';
  if (status === 'CANCELLED') return 'cancelled';
  if (status === 'PAYMENT_EXPIRED') return 'expired';
  if (paymentStatus === 'PAID' &&
      ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(status)) return 'success';
  if (paymentProcessingStatus === 'RECEIVED') return 'processing';
  if (data.awaitingDelayedWebhook) return 'verifying';
  if (data.paymentExpired) return 'expired';
  if (status === 'PENDING' && paymentStatus === 'UNPAID') return 'waiting';
  return 'unavailable';
}
