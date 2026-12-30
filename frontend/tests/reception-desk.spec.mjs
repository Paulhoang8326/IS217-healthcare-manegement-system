import { test, expect } from '@playwright/test';
import { mockSession } from './session.mjs';

test.use({ timezoneId: 'Asia/Ho_Chi_Minh' });

const booking = {
  appointmentId: 10, patientName: 'Phạm Minh An', appointmentCode: 'APT-123ABC',
  scheduleDate: '2026-12-31', shift: 'MORNING', roomCode: 'TD-302', doctorName: 'Nguyễn Thảo Linh',
  status: 'CONFIRMED', paymentStatus: 'PAID', checkedInAt: null,
};

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'RECEPTIONIST');
  await page.clock.install({ time: new Date('2026-12-31T00:15:00+07:00') });
});

async function openDesk(page, respond) {
  await page.route('**/api/appointments?status=CONFIRMED', respond);
  await page.goto('/patients');
  await expect(page.getByText(booking.patientName, { exact: true })).toBeVisible();
}

test('only paid confirmed appointments awaiting check-in are shown, with search and shift filters', async ({ page }) => {
  const rows = [
    booking,
    { ...booking, appointmentId: 11, patientName: 'Đỗ Hà', shift: 'AFTERNOON', appointmentCode: 'APT-456' },
    ...[
      { status: 'PENDING' }, { status: 'CHECKED_IN' }, { status: 'IN_PROGRESS' },
      { status: 'COMPLETED' }, { status: 'CANCELLED' }, { status: 'PAYMENT_EXPIRED' },
      { paymentStatus: 'UNPAID' }, { paymentStatus: null }, { checkedInAt: '2026-12-31T07:10:00' },
    ].map((changes, i) => ({ ...booking, appointmentId: 20 + i, patientName: 'Ẩn ' + i, ...changes })),
  ];
  await openDesk(page, route => route.fulfill({ json: rows }));
  const table = page.getByRole('table');
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.locator('th')).toHaveText(['Phòng', 'Bệnh nhân', 'Bác sĩ', 'Thao tác']);
  await expect(table).not.toContainText(/APT-|thanh toán|dự kiến/i);
  await page.getByLabel('Lọc ca khám').selectOption('AFTERNOON');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('Đỗ Hà');
  const search = page.getByRole('searchbox');
  await search.fill('do ha');
  await expect(table).toContainText('Đỗ Hà');
  await search.fill('pham');
  await expect(page.getByText(/Không có bệnh nhân phù hợp/)).toBeVisible();
  await page.getByLabel('Lọc ca khám').selectOption('');
  await expect(table).toContainText(booking.patientName);
  await search.fill('apt-456');
  await expect(table).toContainText('Đỗ Hà');
});

test('date selection survives polling and other dates are read-only', async ({ page }) => {
  let reads = 0;
  await openDesk(page, route => {
    reads++;
    return route.fulfill({ json: [
      booking, { ...booking, appointmentId: 12, patientName: 'Trần Mai', scheduleDate: '2027-01-01' },
    ] });
  });
  const date = page.getByLabel('Chọn ngày khám');
  await expect(date).toHaveValue('2026-12-31');
  await page.getByRole('button', { name: 'Ngày sau' }).click();
  await expect(date).toHaveValue('2027-01-01');
  await expect(page.getByText('Trần Mai')).toBeVisible();
  const before = reads;
  await page.clock.runFor(16000);
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect(page.getByText('Trần Mai')).toBeVisible();
  await expect(page.locator('tbody button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ngày trước' }).click();
  await expect(date).toHaveValue('2026-12-31');
  await date.fill('2026-12-30');
  await expect(page.getByText(/Không có bệnh nhân chờ tiếp nhận/)).toBeVisible();
  await page.getByRole('button', { name: 'Hôm nay' }).click();
  await expect(page.getByRole('button', { name: 'Tiếp nhận Phạm Minh An' })).toBeEnabled();
});

test('check-in locks repeat clicks and removes the patient after a successful POST', async ({ page }) => {
  let posts = 0;
  let done = false;
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  await page.route('**/api/appointments/10/check-in', async route => {
    expect(route.request().method()).toBe('POST');
    posts++;
    await wait;
    done = true;
    await route.fulfill({ json: { ...booking, status: 'CHECKED_IN' } });
  });
  await openDesk(page, route => route.fulfill({ json: done ? [] : [booking] }));
  const checkIn = page.getByRole('button', { name: 'Tiếp nhận Phạm Minh An' });
  await checkIn.dblclick();
  await expect(checkIn).toBeDisabled();
  await expect.poll(() => posts).toBe(1);
  finish();
  await expect(page.getByText(/Không có bệnh nhân chờ tiếp nhận/)).toBeVisible();
  expect(posts).toBe(1);
});

test('failed check-in keeps the patient and stale lists cannot be used until a refresh succeeds', async ({ page }) => {
  let offline = false;
  await page.route('**/api/appointments/10/check-in', route => {
    offline = true;
    return route.fulfill({ status: 409, body: 'Lịch hẹn đã thay đổi' });
  });
  await openDesk(page, route => route.fulfill(offline ? { status: 503 } : { json: [booking] }));
  const checkIn = page.getByRole('button', { name: 'Tiếp nhận Phạm Minh An' });
  await checkIn.click();
  await expect(page.getByText(/Chưa thể xác minh danh sách/)).toBeVisible();
  await expect(checkIn).toBeDisabled();
  offline = false;
  await page.getByRole('button', { name: 'Làm mới danh sách tiếp nhận' }).click();
  await expect(checkIn).toBeEnabled();
});
