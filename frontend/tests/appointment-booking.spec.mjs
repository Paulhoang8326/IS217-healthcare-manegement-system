import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

const patient = { patientId: 51, fullName: 'Nguyễn Văn UAT', phone: '0900000001', gender: 'MALE' };

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'RECEPTIONIST');
  await page.routeWebSocket('**/ws/appointments', () => {});
  await page.route('**/api/consultation-fees', (route) => route.fulfill({
    json: [{ feeId: 1, feeName: 'Khám tổng quát', specialtyId: 2, price: 100000 }],
  }));
  await page.route('**/api/doctor-schedules?*', (route) => route.fulfill({
    json: [{
      doctorScheduleId: 1, doctorName: 'Bác sĩ Thử', roomCode: 'PK-01',
      shift: 'MORNING', specialtyId: 2, currentBookingCount: 5, maxCapacity: 5,
    }],
  }));
});

test('validates, creates once without a schedule, and selects the patient by phone', async ({ page }) => {
  let createdPatient;
  const posts = [];
  let releaseCreate;
  const createPending = new Promise((resolve) => { releaseCreate = resolve; });
  await page.route('**/api/patients', async (route) => {
    const body = route.request().postDataJSON();
    posts.push(body);
    await createPending;
    createdPatient = { ...body, patientId: patient.patientId };
    await route.fulfill({ status: 201, json: createdPatient });
  });
  await page.route('**/api/patients/search?*', (route) => {
    const { searchParams } = new URL(route.request().url());
    return createdPatient && searchParams.get('query') === createdPatient.phone
      ? route.fulfill({ json: createdPatient })
      : route.fulfill({ status: 404 });
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/appointments');
  await page.getByRole('button', { name: 'Tạo hồ sơ mới', exact: true }).click();
  const form = page.locator('form').filter({ has: page.getByPlaceholder('Ví dụ: Nguyễn Văn An') });
  const submit = form.getByRole('button', { name: 'Tạo hồ sơ mới' });
  const name = form.getByPlaceholder('Ví dụ: Nguyễn Văn An');
  const phone = form.getByPlaceholder('Ví dụ: 0912345678');

  await submit.click();
  await expect(name).toBeFocused();
  await name.fill(patient.fullName);
  await submit.click();
  await expect(phone).toBeFocused();
  expect(posts).toHaveLength(0);

  await phone.fill(patient.phone);
  await form.evaluate((element) => {
    element.requestSubmit();
    element.requestSubmit();
  });
  await expect(form.getByRole('button', { name: 'Đang tạo...' })).toBeDisabled();
  await expect.poll(() => posts.length).toBe(1);
  releaseCreate();
  await expect(form).toHaveCount(0);
  expect(posts).toEqual([expect.objectContaining({ fullName: patient.fullName, phone: patient.phone })]);
  expect(errors).toEqual([]);
  const selected = page.getByRole('heading', { name: patient.fullName });
  await expect(selected).toBeVisible();

  await page.getByRole('button', { name: 'Làm mới form' }).click();
  await expect(selected).toHaveCount(0);
  await page.getByPlaceholder('SĐT hoặc CCCD bệnh nhân...').fill(patient.phone);
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  await expect(selected).toBeVisible();
});

test('checks full capacity when booking without blocking patient creation', async ({ page }) => {
  let bookingRequests = 0;
  await page.route('**/api/appointments/walk-in', (route) => {
    bookingRequests++;
    return route.fulfill({ status: 400, body: 'Doctor schedule is full' });
  });
  await page.route('**/api/patients', (route) => route.fulfill({ status: 201, json: patient }));

  await page.goto('/appointments');
  await page.getByText('Khám tổng quát', { exact: true }).click();
  await page.getByRole('button', { name: /BS\. Thử/ }).click();
  await page.getByRole('button', { name: 'Tạo hồ sơ mới', exact: true }).click();
  await page.getByPlaceholder('Ví dụ: Nguyễn Văn An').fill(patient.fullName);
  await page.getByPlaceholder('Ví dụ: 0912345678').fill(patient.phone);
  await page.locator('form').getByRole('button', { name: 'Tạo hồ sơ mới' }).click();
  await expect(page.getByRole('heading', { name: patient.fullName })).toBeVisible();

  await page.getByRole('button', { name: 'TIẾP ĐÓN & THU TIỀN' }).click();
  await expect(page.getByText('Ca khám này đã vừa mới hết chỗ. Vui lòng chọn ca trực khác.')).toBeVisible();
  expect(bookingRequests).toBe(0);
});
