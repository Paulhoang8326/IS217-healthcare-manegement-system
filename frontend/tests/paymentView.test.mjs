import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentView, watchPaymentExpiry } from '../src/pages/patient/paymentView.ts';

const start = Date.parse('2026-11-17T09:00:00+07:00');
const expiry = '2026-11-17T09:30:00';

test('QR expires offline at 30:00 even if the last result at 29:59 was unpaid', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
  let state = 'waiting';
  const watch = watchPaymentExpiry(() => { state = 'verifying'; });
  state = watch.update(expiry);
  t.mock.timers.tick(1_799_000);
  assert.equal(watch.update(expiry), 'waiting');
  t.mock.timers.tick(1000);
  assert.equal(state, 'verifying');
  t.mock.timers.tick(2000);
  watch.check();
  assert.equal(state, 'verifying');
  assert.equal(watch.update(expiry), 'verifying');
  assert.equal(watch.update('2026-11-17T09:35:00'), 'verifying');
  watch.stop();
});

test('opening late or returning to a suspended tab respects the original deadline', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start + 1_790_000 });
  let hidden = false;
  const watch = watchPaymentExpiry(() => { hidden = true; });
  assert.equal(watch.update('2026-11-17T02:30:00Z'), 'waiting');
  t.mock.timers.setTime(start + 1_802_000);
  watch.check();
  assert.equal(hidden, true);
  watch.stop();
});

test('missing deadline blocks QR and unmount cancels expiry', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
  const watch = watchPaymentExpiry(() => assert.fail('timer survived unmount'));
  assert.equal(watch.update(null), 'unavailable');
  assert.equal(watch.update('invalid'), 'unavailable');
  assert.equal(watch.update(expiry), 'waiting');
  watch.stop();
  t.mock.timers.tick(1_800_000);
});

const pending = { status: 'PENDING', paymentStatus: 'UNPAID' };
for (const [label, data, expected] of [
  ['open reservation', pending, 'waiting'],
  ['transfer received', { ...pending, paymentProcessingStatus: 'RECEIVED' }, 'processing'],
  ['deadline with slot held', { ...pending, paymentExpired: true, awaitingDelayedWebhook: true }, 'verifying'],
  ['deadline passed', { ...pending, paymentExpired: true }, 'expired'],
  ['released slot', { status: 'PAYMENT_EXPIRED' }, 'expired'],
  ['cancelled', { status: 'CANCELLED', paymentStatus: 'PAID' }, 'cancelled'],
  ['refund due', { status: 'PAYMENT_EXPIRED', paymentProcessingStatus: 'PENDING_REFUND' }, 'refund'],
  ['refund completed', { ...pending, paymentProcessingStatus: 'REFUNDED' }, 'refunded'],
  ['invoice alone', { ...pending, paymentStatus: 'PAID' }, 'unavailable'],
  ['appointment alone', { ...pending, status: 'CONFIRMED' }, 'unavailable'],
  ['confirmed and paid', { status: 'CONFIRMED', paymentStatus: 'PAID' }, 'success'],
]) {
  test(label, () => assert.equal(paymentView(data), expected));
}
