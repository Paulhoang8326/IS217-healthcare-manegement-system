// Laravel's LocalDateTime has no offset. The clinic uses Vietnam time.
export function paymentDeadline(value?: string | null) {
  if (!value) return NaN;
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : value + '+07:00');
}

export interface AppointmentPayment {
  status: string;
  paymentStatus?: string;
  paymentExpiresAt?: string | null;
  paymentProcessingStatus?: string;
  paymentExpired?: boolean;
  awaitingDelayedWebhook?: boolean;
}

export function paymentView(data: AppointmentPayment) {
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

// Stop offering QR at the deadline. Only the server knows whether a delayed
// transfer can still be applied, or the slot has already been released.
export function appointmentStatus(app: AppointmentPayment, now: number) {
  if (app.status !== 'PENDING') return app.status;
  const view = paymentView(app);
  if (view === 'expired') return 'PAYMENT_EXPIRED';
  if (view === 'processing' || view === 'verifying') return 'VERIFYING';
  if (view === 'refund' || view === 'refunded') {
    return app.paymentExpired && !app.awaitingDelayedWebhook ? 'PAYMENT_EXPIRED' : 'VERIFYING';
  }
  const deadline = paymentDeadline(app.paymentExpiresAt);
  if (view !== 'waiting' || !Number.isFinite(deadline)) return 'UNAVAILABLE';
  return now >= deadline ? 'VERIFYING' : 'PENDING';
}

export interface Invoice {
  appointmentId?: number | null;
  paymentStatus: string;
}

export function invoiceStatus(invoice: Invoice, app?: AppointmentPayment) {
  const { paymentStatus } = invoice;
  if (invoice.appointmentId == null) return paymentStatus;
  if (app?.status === 'CANCELLED' || app?.status === 'PAYMENT_EXPIRED') return app.status;
  if (paymentStatus === 'PAID' || paymentStatus === 'CANCELLED' ||
      paymentStatus === 'EXPIRED' || paymentStatus === 'PAYMENT_EXPIRED') return paymentStatus;
  if (!app) return 'UNAVAILABLE';
  if (app.paymentStatus === 'PAID') return 'PAID';
  if (app.status === 'VERIFYING') return 'VERIFYING';
  return app.status === 'PENDING' ? paymentStatus : 'UNAVAILABLE';
}

export function invoiceTab(status: string) {
  if (status === 'CANCELLED' || status === 'EXPIRED' || status === 'PAYMENT_EXPIRED') return 'CANCELLED';
  return status === 'PAID' ? 'PAID' : 'UNPAID';
}

export const receptionGroups = [
  { status: 'CONFIRMED', label: 'Chờ tiếp nhận' },
  { status: 'CHECKED_IN', label: 'Đã check-in' },
  { status: 'PENDING', label: 'Chờ thanh toán' },
  { status: 'VERIFYING', label: 'Đang đối soát' },
] as const;
