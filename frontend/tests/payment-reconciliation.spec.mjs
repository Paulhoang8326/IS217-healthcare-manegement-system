import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

function pendingAppointment(expiresAt) {
  return {
    appointmentId: 123,
    appointmentCode: 'APT-AB12CD34',
    patientName: 'UAT Patient',
    scheduleDate: '2026-11-17',
    doctorName: 'UAT Doctor',
    roomCode: 'UAT-1',
    appointmentTime: '09:00:00',
    queueNum: 1,
    feePrice: 150000,
    expectedPaymentAmount: 150000,
    shift: 'MORNING',
    status: 'PENDING',
    paymentStatus: 'UNPAID',
    paymentExpiresAt: expiresAt,
  };
}

test('the payment page removes an expired QR and waits for a confirmed payment', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  const now = new Date('2026-11-17T02:29:55Z');
  await page.clock.install({ time: now });
  await page.route('https://vietqr.app/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
  }));
  await page.route('**/api/payment-records/sepay/config', route => route.fulfill({
    json: { mode: 'sandbox', bank: 'MB', account: '0000000001' },
  }));
  const appointment = pendingAppointment('2026-11-17T09:30:00');
  await page.route('**/api/appointments/123', route => route.fulfill({ json: appointment }));

  await page.goto('/patient/payment/123');
  await expect(page.getByAltText('Mã VietQR thanh toán')).toBeVisible();
  Object.assign(appointment, { paymentExpired: true, awaitingDelayedWebhook: true });
  await page.clock.runFor(6000);
  await expect(page.getByAltText('Mã VietQR thanh toán')).toHaveCount(0);
  await expect(page.getByText(/đang kiểm tra kết quả cuối cùng/)).toBeVisible();

  Object.assign(appointment, { status: 'CONFIRMED', paymentStatus: 'PAID', awaitingDelayedWebhook: false });
  await page.clock.runFor(4000);
  await expect(page.getByText(/Thanh toán thành công/i).first()).toBeVisible();
});

test('the appointment list pauses reads while hidden and refreshes on return', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.clock.install({ time: new Date('2026-11-17T02:00:00Z') });
  await page.route('**/api/patients/me', route => route.fulfill({ json: { patientId: 7 } }));
  const appointment = pendingAppointment('2026-11-17T09:30:00');
  let listReads = 0;
  let detailReads = 0;
  await page.route('**/api/appointments?patientId=7', route => {
    listReads++;
    return route.fulfill({ json: [appointment] });
  });
  await page.route('**/api/appointments/123', route => {
    detailReads++;
    return route.fulfill({ json: appointment });
  });
  await page.goto('/patient/appointments');
  await expect(page.getByText('BS. UAT Doctor', { exact: true })).toBeVisible();
  expect(listReads).toBe(1);
  expect(detailReads).toBe(1);

  async function setHidden(value) {
    await page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    }, value);
  }
  await setHidden(true);
  await page.clock.runFor(16_000);
  expect(listReads).toBe(1);
  expect(detailReads).toBe(1);

  Object.assign(appointment, { status: 'CONFIRMED', paymentStatus: 'PAID' });
  await setHidden(false);
  await expect.poll(() => listReads).toBe(2);
  await expect(page.getByText('Đã Xác Nhận', { exact: true })).toBeVisible();
  expect(detailReads).toBe(1);
});

test('the booking assistant does not offer another transfer while reconciling', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.clock.install({ time: new Date('2026-11-17T02:30:05Z') });
  const appointment = {
    ...pendingAppointment('2026-11-17T09:30:00'),
    paymentExpiresAtIso: '2026-11-17T09:30:00+07:00',
    paymentExpired: true,
    awaitingDelayedWebhook: true,
  };
  const answer = { status: 'PENDING_PAYMENT', message: 'HMS đang kiểm tra giao dịch đến trễ.', branches: [], schedules: [], appointment };
  const session = { conversationId: 'local-booking', status: 'PENDING_PAYMENT', active: true, current: answer, version: 1,
    hasMore: false, turns: [{ version: 1, message: 'Xác nhận', response: answer }] };
  await page.route('**/api/assistant/sessions/active', route => route.fulfill({ json: { session } }));
  await page.route('**/api/assistant/sessions/local-booking', route => route.fulfill({ json: session }));
  await page.goto('/patient/appointments');
  await page.getByRole('button', { name: 'Mở trợ lý đặt lịch' }).click();
  const chat = page.getByRole('dialog', { name: 'Trợ lý đặt lịch' });
  await expect(chat.getByText('Đang đối soát')).toBeVisible();
  await expect(chat.getByText('HMS đang kiểm tra giao dịch đến trễ.')).toBeVisible();
  await expect(chat.getByText(/Nội dung chuyển khoản/)).toHaveCount(0);
  await expect(chat.getByRole('button', { name: 'Tìm lại ca tương tự' })).toHaveCount(0);

  Object.assign(appointment, { paymentProcessingStatus: 'PENDING_REFUND', awaitingDelayedWebhook: false });
  answer.message = 'Giao dịch đang chờ xử lý hoàn tiền.';
  await page.clock.runFor(5000);
  await expect(chat.getByText('Đang chờ hoàn tiền', { exact: true })).toBeVisible();
  await expect(chat.getByText(/Nội dung chuyển khoản/)).toHaveCount(0);
});
