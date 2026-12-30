import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

const visits = [
  { medicalRecordId: 11, status: 'COMPLETED', doctorName: 'Nguyễn An', initialDiagnosis: 'Viêm họng', appointmentDate: '2026-12-18' },
  { medicalRecordId: 12, status: 'LOCKED', doctorName: 'Trần Bình', initialDiagnosis: 'Viêm mũi', appointmentDate: '2026-12-15' },
];
const detail = {
  prescriptionDetailId: 71, medicineId: 7, medicineName: 'Thuốc A', quantity: 6,
  dosage: '1 viên', frequency: 'Ngày 2 lần', duration: '3 ngày', instruction: 'Sau ăn',
};
const prescriptions = [
  {
    prescriptionId: 31, medicalRecordId: 11, active: true, createdAt: '2026-12-19T09:00:00',
    details: [detail, { ...detail, prescriptionDetailId: 72, medicineId: 8, medicineName: 'Thuốc B', instruction: null }],
  },
  {
    prescriptionId: 32, medicalRecordId: 12, active: true, createdAt: '2026-12-15T11:00:00',
    details: [{ ...detail, prescriptionDetailId: 73, medicineId: 9, medicineName: 'Thuốc C' }],
  },
];

const dispensed = {
  ...prescriptions[0], active: false, paymentStatus: 'PAID', historyId: 8, dispensedAt: '2026-12-20T09:15:00',
  note: 'Lời dặn cũ', details: [{ ...detail, medicineName: 'Thuốc lần trước', quantity: 3 }],
};
const legacy = {
  ...prescriptions[1], active: false, historyId: 9, dispensedAt: null, paymentStatus: 'PAID',
  prescriptionId: 33, details: [{ ...detail, medicineName: 'Thuốc D' }],
};

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.route('**/api/medical-records', route => route.fulfill({ json: visits }));
  await page.route('**/api/prescriptions', route => route.fulfill({ json: prescriptions }));
});

test('only the selected prescription shows its details and patients cannot dispense it', async ({ page }) => {
  await page.goto('/patient/prescriptions');
  const pending = page.getByRole('region', { name: 'Chờ cấp phát' });
  const first = pending.getByRole('button', { name: /Đơn thuốc #31/ });
  const next = pending.getByRole('button', { name: /Đơn thuốc #32/ });
  await expect(pending.getByRole('article')).toHaveCount(2);
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(first).toContainText('2 loại thuốc');
  await expect(first).toContainText('Chờ cấp phát');
  await expect(next).toContainText('1 loại thuốc');
  await expect(page.getByText('Thuốc A')).toBeHidden();
  await expect(page.getByText('Tất cả', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Ngày kê: 19/12/2026')).toBeVisible();
  await expect(page.getByText('BS. Nguyễn An')).toBeVisible();
  await first.click();
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Chẩn đoán: Viêm họng')).toBeVisible();
  await expect(page.getByText('Thuốc C', { exact: true })).toBeHidden();
  const medicine = page.getByRole('listitem').filter({ hasText: 'Thuốc A' });
  for (const text of ['1 viên', 'Ngày 2 lần', '3 ngày', 'Hướng dẫn: Sau ăn', 'Số lượng: 6']) {
    await expect(medicine).toContainText(text);
  }
  const second = page.getByRole('listitem').filter({ hasText: 'Thuốc B' });
  await expect(second).toBeVisible();
  await expect(second).not.toContainText(/Hướng dẫn|undefined|null/);
  await expect(page.getByText('Chưa có đơn thuốc để hiển thị.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Cấp phát/i })).toHaveCount(0);
  await next.press('Enter');
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Thuốc A')).toBeHidden();
  await expect(page.getByText('Thuốc C', { exact: true })).toBeVisible();
  await next.press('Space');
  await expect(next).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Thuốc C', { exact: true })).toBeHidden();
});

test('a locked visit can be opened by recordId and the filter can be cleared', async ({ page }) => {
  await page.goto('/patient/prescriptions?recordId=12');
  await expect(page.getByText('Hồ sơ y tế #12')).toBeVisible();
  await page.getByRole('button', { name: /Đơn thuốc #32/ }).click();
  const lockedMedicine = page.getByText('Thuốc C', { exact: true });
  await expect(lockedMedicine).toBeVisible();
  await expect(page.getByText('BS. Trần Bình')).toBeVisible();
  await expect(page.getByText('Thuốc A')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await expect(page).toHaveURL(/\/patient\/prescriptions$/);
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(lockedMedicine).toBeHidden();
  await page.getByRole('button', { name: /Đơn thuốc #31/ }).click();
  await expect(page.getByText('Thuốc A')).toBeVisible();
});

test('shows the empty state when there are no pending or historical prescriptions', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [] }));
  await page.goto('/patient/prescriptions');
  await expect(page.getByText('Chưa có đơn thuốc để hiển thị.')).toBeVisible();
  await expect(page.getByText('Bạn chưa được kê đơn thuốc nào.')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a visit with no prescriptions does not display another visit’s medicines', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [prescriptions[0]] }));
  await page.goto('/patient/prescriptions?recordId=12');
  await expect(page.getByText('Hồ sơ y tế 12 chưa có đơn thuốc để hiển thị.')).toBeVisible();
  await expect(page.getByText('Thuốc A')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await page.getByRole('button', { name: /Đơn thuốc #31/ }).click();
  await expect(page.getByText('Thuốc A')).toBeVisible();
});

test('a failed prescription request shows an error instead of an empty list and can be retried', async ({ page }) => {
  let failed = true;
  await page.route('**/api/prescriptions', route => failed ? route.fulfill({ status: 500 }) : route.fallback());
  await page.goto('/patient/prescriptions');
  await expect(page.getByRole('alert')).toContainText('Không thể tải danh sách đơn thuốc');
  await expect(page.getByText('Chưa có đơn thuốc để hiển thị.')).toHaveCount(0);
  failed = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await page.getByRole('button', { name: /Đơn thuốc #31/ }).click();
  await expect(page.getByText('Thuốc A')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a response missing details is reported as a load error', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [{ prescriptionId: 31, medicalRecordId: 11, active: true }] }));
  await page.goto('/patient/prescriptions');
  await expect(page.getByRole('alert')).toContainText('Không thể tải danh sách đơn thuốc');
  await expect(page.getByText('Chưa có đơn thuốc để hiển thị.')).toHaveCount(0);
});

test('a medical record outage does not hide prescriptions or their instructions', async ({ page }) => {
  await page.route('**/api/medical-records', route => route.fulfill({ status: 500 }));
  await page.goto('/patient/prescriptions?recordId=11');
  await page.getByRole('button', { name: /Đơn thuốc #31/ }).click();
  await expect(page.getByText('Thuốc A')).toBeVisible();
  await expect(page.getByText('Hướng dẫn: Sau ăn')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Không thể tải thông tin hồ sơ');
});

test('the status filters separate previous dispenses from the reissued prescription with the same ID', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({
    json: [
      ...prescriptions, dispensed,
      { ...dispensed, historyId: 7, dispensedAt: '2026-12-19T14:00:00', details: [{ ...detail, quantity: 2 }] },
      { ...dispensed, medicalRecordId: 12, historyId: 6 },
    ],
  }));
  await page.goto('/patient/prescriptions?recordId=11');
  const active = page.getByRole('region', { name: 'Chờ cấp phát' });
  const history = page.getByRole('region', { name: 'Lịch sử' });
  const filters = page.getByRole('group', { name: 'Lọc đơn thuốc theo trạng thái' });
  const pendingFilter = filters.getByRole('button', { name: /Chờ cấp phát/ });
  const historyFilter = filters.getByRole('button', { name: /Lịch sử/ });
  await expect(filters.getByRole('button')).toHaveCount(2);
  await expect(pendingFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(pendingFilter).toContainText('1');
  await expect(historyFilter).toHaveAttribute('aria-pressed', 'false');
  await expect(historyFilter).toContainText('2');
  await expect(active.getByRole('article')).toHaveCount(1);
  await expect(history).toHaveCount(0);
  await active.getByRole('button', { name: /Đơn thuốc #31/ }).click();
  await expect(active.getByText('Thuốc A')).toBeVisible();

  await historyFilter.click();
  await expect(historyFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(pendingFilter).toHaveAttribute('aria-pressed', 'false');
  await expect(active).toHaveCount(0);
  await expect(history.getByRole('article')).toHaveCount(2);
  const previous = history.getByRole('button', { name: /09:15 · 20\/12\/2026/ });
  await expect(previous).toContainText('Đã cấp phát');
  await expect(previous).toHaveAttribute('aria-expanded', 'false');
  await expect(history.getByText('Thuốc lần trước')).toBeHidden();
  await previous.click();
  await expect(active.getByText('Thuốc A')).toBeHidden();
  await expect(history.getByText('Thuốc lần trước')).toBeVisible();
  await expect(history.getByText('Số lượng: 3')).toBeVisible();
  await expect(history.getByText(/Lời dặn cũ/).first()).toBeVisible();
  await expect(history.getByText('Số lượng: 2')).toBeHidden();
  await history.getByRole('button', { name: /14:00/ }).click();
  await expect(history.getByText('Số lượng: 2')).toBeVisible();
  await expect(previous).toHaveAttribute('aria-expanded', 'false');
  await pendingFilter.click();
  await expect(history).toHaveCount(0);
  await expect(active.getByRole('button', { name: /Đơn thuốc #31/ })).toHaveAttribute('aria-expanded', 'false');
  await historyFilter.press('Enter');
  await expect(history.getByRole('article')).toHaveCount(2);
  await expect(history.getByText('Số lượng: 2')).toBeHidden();
});

test('paid history without a dispense timestamp opens by default and retains its medicines', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [legacy] }));
  await page.goto('/patient/prescriptions');
  const filters = page.getByRole('group', { name: 'Lọc đơn thuốc theo trạng thái' });
  const history = page.getByRole('region', { name: 'Lịch sử' });
  await expect(filters.getByRole('button')).toHaveCount(2);
  await expect(filters.getByRole('button', { name: /Lịch sử/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/chưa có đơn thuốc để hiển thị|Đơn cũ|Chưa xác minh/i)).toHaveCount(0);
  const row = history.getByRole('button', { name: /Đơn thuốc #33/ });
  await expect(row).toContainText('Ngày kê: 15/12/2026');
  await expect(row).not.toContainText(/Chờ cấp phát|Đã cấp phát|Cấp lúc/);
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(history.getByText('Thuốc D', { exact: true })).toBeHidden();
  await row.click();
  await expect(history.getByText('Thuốc D', { exact: true })).toBeVisible();
  await expect(history.getByText('Số lượng: 6')).toBeVisible();
  await expect(history.getByText('Hướng dẫn: Sau ăn')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await filters.getByRole('button', { name: /Chờ cấp phát/ }).click();
  await expect(page.getByText('Hiện không có đơn thuốc chờ cấp phát.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('the initial tab follows the selected visit and is recalculated after clearing the filter', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [prescriptions[0], legacy] }));
  await page.goto('/patient/prescriptions?recordId=12');
  const filters = page.getByRole('group', { name: 'Lọc đơn thuốc theo trạng thái' });
  await expect(filters.getByRole('button', { name: /Lịch sử/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('button', { name: /Đơn thuốc #33/ }).click();
  await expect(page.getByText('Thuốc D', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await expect(filters.getByRole('button', { name: /Chờ cấp phát/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Đơn thuốc #31/ })).toBeVisible();
  await expect(page.getByText('Thuốc D', { exact: true })).toHaveCount(0);
});

test('inactive orders without a paid history entry or a dispense timestamp stay hidden', async ({ page }) => {
  await page.route('**/api/prescriptions', route => route.fulfill({
    json: [
      { ...legacy, paymentStatus: 'UNPAID' },
      { ...legacy, historyId: 10, paymentStatus: 'PARTIAL' },
      { ...legacy, historyId: undefined },
    ],
  }));
  await page.goto('/patient/prescriptions');
  await expect(page.getByText('Chưa có đơn thuốc để hiển thị.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('mobile history labels only confirmed dispenses and counts each saved order', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [legacy, dispensed] }));
  await page.goto('/patient/prescriptions');
  const history = page.getByRole('region', { name: 'Lịch sử' });
  const filters = page.getByRole('group', { name: 'Lọc đơn thuốc theo trạng thái' });
  await expect(filters.getByRole('button', { name: /Chờ cấp phát/ })).toContainText('0');
  await expect(filters.getByRole('button', { name: /Lịch sử/ })).toContainText('2');
  expect(await filters.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(history.getByRole('article')).toHaveCount(2);
  const confirmed = history.getByRole('button', { name: /Đơn thuốc #31/ });
  await expect(confirmed).toContainText('Đã cấp phát');
  await expect(history.getByRole('button', { name: /Đơn thuốc #33/ })).not.toContainText('Đã cấp phát');
  await confirmed.click();
  await expect(history.getByText('Thuốc lần trước')).toBeVisible();
  await expect(page.getByText(/Đơn cũ|Chưa xác minh/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Cấp phát/i })).toHaveCount(0);
  expect(await history.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('the empty history filter never shows pending orders and switching back restores them', async ({ page }) => {
  await page.goto('/patient/prescriptions');
  const filters = page.getByRole('group', { name: 'Lọc đơn thuốc theo trạng thái' });
  const history = filters.getByRole('button', { name: /Lịch sử/ });
  await expect(history).toContainText('0');
  await history.click();
  await expect(page.getByText('Chưa có đơn thuốc trong lịch sử.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await filters.getByRole('button', { name: /Chờ cấp phát/ }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByText('Chưa có đơn thuốc trong lịch sử.')).toHaveCount(0);
});

test('prescription dates and medicine counts do not overlap with the tablet sidebar open', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.route('**/api/prescriptions', route => route.fulfill({ json: [...prescriptions, dispensed] }));
  await page.goto('/patient/prescriptions');
  const filters = page.getByRole('group', { name: 'Lọc đơn thuốc theo trạng thái' });
  for (const status of ['Chờ cấp phát', 'Lịch sử']) {
    await filters.getByRole('button', { name: new RegExp(status) }).click();
    await page.getByRole('complementary').hover();
    const row = page.getByRole('button', { name: /Đơn thuốc #31/ });
    await expect(row).toBeVisible();
    const date = row.getByText(/^(Ngày kê:|Cấp lúc)/);
    const quantity = row.getByText(/loại thuốc/);
    expect(await date.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const dateBox = await date.boundingBox();
    const countBox = await quantity.boundingBox();
    expect(
      dateBox.x + dateBox.width <= countBox.x ||
      dateBox.y + dateBox.height <= countBox.y ||
      countBox.y + countBox.height <= dateBox.y
    ).toBe(true);
  }
});
