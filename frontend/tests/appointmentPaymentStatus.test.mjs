import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appointmentStatus, invoiceStatus, invoiceTab, receptionGroups,
} from '../src/utils/appointmentPaymentStatus.ts';

const deadline = Date.parse('2026-12-29T09:30:00+07:00');
const pending = {
  status: 'PENDING',
  paymentStatus: 'UNPAID',
  paymentExpiresAt: '2026-12-29T09:30:00',
};
const invoice = { appointmentId: 123, paymentStatus: 'UNPAID' };

for (const [label, changes, now, expectedGroup, expectedBadge, expectedTab] of [
  ['open', {}, deadline - 1, 'Chờ thanh toán', 'UNPAID', 'UNPAID'],
  ['at deadline with stale list', {}, deadline, 'Đang đối soát', 'VERIFYING', 'UNPAID'],
  ['waiting for webhook', { paymentExpired: true, awaitingDelayedWebhook: true },
    deadline + 1000, 'Đang đối soát', 'VERIFYING', 'UNPAID'],
  ['transfer received', { paymentExpired: true, paymentProcessingStatus: 'RECEIVED' },
    deadline + 90000, 'Đang đối soát', 'VERIFYING', 'UNPAID'],
  ['server time expired before local clock', { paymentExpired: true, awaitingDelayedWebhook: false },
    deadline - 1000, undefined, 'PAYMENT_EXPIRED', 'CANCELLED'],
  ['pending after grace', { paymentExpired: true, awaitingDelayedWebhook: false },
    deadline + 60000, undefined, 'PAYMENT_EXPIRED', 'CANCELLED'],
  ['scheduler released slot', { status: 'PAYMENT_EXPIRED' },
    deadline, undefined, 'PAYMENT_EXPIRED', 'CANCELLED'],
  ['cancelled', { status: 'CANCELLED' }, deadline - 1, undefined, 'CANCELLED', 'CANCELLED'],
  ['confirmed near cutoff', { status: 'CONFIRMED', paymentStatus: 'PAID' },
    deadline + 1000, 'Chờ tiếp nhận', 'PAID', 'PAID'],
  ['checked in', { status: 'CHECKED_IN', paymentStatus: 'PAID' },
    deadline + 1000, 'Đã check-in', 'PAID', 'PAID'],
  ['missing deadline', { paymentExpiresAt: null }, deadline, undefined, 'UNAVAILABLE', 'UNPAID'],
  ['invalid deadline', { paymentExpiresAt: 'invalid' }, deadline, undefined, 'UNAVAILABLE', 'UNPAID'],
]) {
  test(label, () => {
    const app = { ...pending, ...changes };
    const status = appointmentStatus(app, now);
    const group = receptionGroups.find(g => g.status === status);
    const badge = invoiceStatus(invoice, { ...app, status });
    assert.equal(group?.label, expectedGroup);
    assert.equal(badge, expectedBadge);
    assert.equal(invoiceTab(badge), expectedTab);
  });
}

test('unavailable booking blocks payment and does not erase settled invoices', () => {
  assert.equal(invoiceStatus(invoice), 'UNAVAILABLE');
  assert.equal(invoiceStatus(invoice, { status: 'UNAVAILABLE' }), 'UNAVAILABLE');
  assert.equal(invoiceStatus({ ...invoice, paymentStatus: 'PAID' }), 'PAID');
});

test('non-appointment invoices keep their own payment status', () => {
  for (const paymentStatus of ['UNPAID', 'PARTIAL', 'PAID']) {
    const badge = invoiceStatus({ paymentStatus, appointmentId: null });
    assert.equal(badge, paymentStatus);
    assert.equal(invoiceTab(badge), paymentStatus === 'PAID' ? 'PAID' : 'UNPAID');
  }
});
