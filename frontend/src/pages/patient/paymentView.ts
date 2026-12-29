import { paymentDeadline } from '../../utils/appointmentPaymentStatus.ts';
export { paymentDeadline, paymentView } from '../../utils/appointmentPaymentStatus.ts';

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
