import { test, expect } from '@playwright/test';
import { mockSession } from './session.mjs';

const medicines = [
  { medicineId: 1, medicineName: 'Thuốc A', activeIngredient: 'Hoạt chất A', unit: 'Viên' },
  { medicineId: 2, medicineName: 'Thuốc B', activeIngredient: 'Hoạt chất B', unit: 'Gói' },
];

const lots = [
  { medicineLotId: 1, medicineId: 1, lotNumber: 'LO-01', expiryDate: '2027-01-03', quantity: 10, importDate: '2026-12-20' },
  { medicineLotId: 2, medicineId: 1, lotNumber: 'LO-02', expiryDate: '2025-01-01', quantity: 100 },
  { medicineLotId: 3, medicineId: 2, lotNumber: 'LO-03', expiryDate: '2028-11-20', quantity: 42 },
  { medicineLotId: 4, medicineId: 2, lotNumber: 'LO-04', expiryDate: '2027-01-05', quantity: 0 },
].map(lot => ({ ...lot, importPrice: 3000, active: true, manufacturingDate: '2024-01-01' }));

const records = ['An', 'Bình', 'Cường'].map((name, i) => ({
  medicalRecordId: i + 1, patientId: i + 1, patientName: 'Bệnh nhân ' + name,
  doctorName: 'Bác sĩ ' + (i + 1), clinicalConclusion: 'Hồ sơ mẫu ' + (i + 1),
}));

const makeQueue = () => records.map(({ medicalRecordId }, i) => ({
  medicalRecordId, prescriptionId: 101 + i, active: true,
  paymentStatus: i === 1 ? 'PENDING' : 'PAID', totalPrice: 50000,
  createdAt: '2026-12-30T09:30:00', details: [{
    prescriptionDetailId: i + 1000, medicineId: 1, medicineName: 'Thuốc A',
    instruction: 'Thông tin mẫu', quantity: i === 2 ? 15 : 10,
  }],
}));

async function setup(page, role = 'PHARMACIST') {
  await mockSession(page, role);
  await page.clock.setFixedTime(new Date('2026-12-30T05:00:00Z'));
  const queue = makeQueue();
  const writes = [];
  let activeLots = [...lots];
  const respond = (url, data) => page.route('**/api/' + url, route => route.fulfill({ json: data() }));
  await respond('medicines', () => medicines);
  await respond('medicine-lots', () => activeLots);
  await respond('prescriptions', () => queue.filter(p => p.active));
  await respond('medical-records', () => records);
  await respond('patients/*', () => ({ gender: 'MALE', dateOfBirth: '2001-10-15' }));
  await respond('payment-records/sepay/config', () => ({ mode: 'disabled' }));
  await page.route('**/api/medicine-lots/*', route => {
    writes.push([route.request().method(), route.request().url().split('/api/')[1]]);
    activeLots = activeLots.filter(lot => lot.medicineLotId !== 1);
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/payment-records/prescriptions/*/cash', route => {
    writes.push([route.request().method(), route.request().url().split('/api/')[1]]);
    queue[1].paymentStatus = 'PAID';
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/prescriptions/*/dispense', route => {
    const id = Number(route.request().url().split('/').at(-2));
    const prescription = queue.find(item => item.prescriptionId === id);
    writes.push([route.request().method(), route.request().url().split('/api/')[1]]);
    prescription.active = false;
    return route.fulfill({ json: prescription });
  });
  return { queue, writes };
}

test('import history searches lots and ingredients and preserves date filters for administrators', async ({ page }) => {
  const { writes } = await setup(page, 'ADMIN');
  await page.goto('/import-history');
  await expect(page.getByText('LO-01')).toBeVisible();
  await expect(page.getByText('Nhập 20/12/2026')).toBeVisible();
  await page.getByRole('button', { name: /Sắp hết hạn 1/ }).click();
  await expect(page.getByText('LO-01')).toBeVisible();
  await expect(page.getByText('LO-04')).toBeVisible();
  await expect(page.getByText('LO-02')).toHaveCount(0);
  await page.getByRole('button', { name: /Đã hết hạn/ }).click();
  await expect(page.getByText('LO-02')).toBeVisible();
  await page.getByLabel('Hạn dùng', { exact: true }).selectOption('normal');
  await expect(page.getByText('LO-03')).toBeVisible();
  await expect(page.getByText('126.000 đ')).toBeVisible();
  const search = page.getByPlaceholder(/Tìm số lô/);
  await search.fill('hoạt chất a');
  await page.getByText('Xóa bộ lọc').click();
  await search.fill('lo-02');
  await expect(page.getByText('LO-02')).toBeVisible();
  await expect(page.getByText('LO-01')).toHaveCount(0);
  await page.getByLabel('Xóa tìm kiếm').click();
  await page.getByRole('button', { name: 'Giá trị tồn' }).click();
  await expect(page.locator('tbody tr').first()).toContainText('LO-04');
  await page.getByRole('button', { name: 'Giá trị tồn' }).click();
  await expect(page.locator('tbody tr').first()).toContainText('LO-02');
  expect(writes).toEqual([]);
});

test('lot removal requires confirmation and refreshes only after a successful delete', async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto('/import-history');
  const remove = page.getByRole('button', { name: /Hủy bỏ lô thuốc LO-01/ });
  page.once('dialog', dialog => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  expect(writes).toEqual([]);
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  await expect(page.getByText('Hiển thị 3 / 3 lô thuốc')).toBeVisible();
  await expect(remove).toHaveCount(0);
  expect(writes).toEqual([['DELETE', 'medicine-lots/1']]);
});

test('queue matches doctor, patient and Rx and blocks shortages and unpaid prescriptions', async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto('/dispensing');
  const details = page.getByRole('region', { name: 'Chi tiết đơn thuốc' });
  await expect(details.getByText('Bệnh nhân An')).toBeVisible();
  await expect(details.getByText('Xác nhận cấp phát')).toBeEnabled();
  const search = page.getByPlaceholder(/Tìm mã đơn/);
  for (const term of ['bác sĩ 3', 'cường', 'rx-103']) {
    await search.fill(term);
    await expect(details.getByText('Thiếu 5')).toBeVisible();
    await expect(details.getByText('Xác nhận cấp phát')).toBeDisabled();
  }
  await page.getByRole('button', { name: /Chờ thu tiền/ }).click();
  await expect(details.getByRole('button', { name: 'Chờ thanh toán' })).toBeDisabled();
  await expect(details.getByText('PR-102')).toBeVisible();
  await expect(details.getByText(/QR chưa khả dụng/)).toBeVisible();
  expect(writes).toEqual([]);
});

test('cash and dispense target the selected prescription and history is read-only after reload', async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto('/dispensing');
  await page.getByRole('button', { name: /RX-102/ }).click();
  await page.getByRole('button', { name: 'Xác nhận tiền mặt đơn thuốc' }).click();
  await page.getByRole('button', { name: 'Xác nhận cấp phát' }).click();
  await expect(page.getByRole('button', { name: /RX-102/ })).toHaveCount(0);
  expect(writes).toEqual([
    ['POST', 'payment-records/prescriptions/102/cash'], ['POST', 'prescriptions/102/dispense'],
  ]);
  await page.reload();
  await page.getByRole('button', { name: 'Lịch sử cấp phát' }).click();
  await expect(page.getByText('Đã cấp phát lúc', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /RX-102/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận cấp phát' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Xác nhận tiền mặt/ })).toHaveCount(0);
});

test('a refresh keeps the displayed prescription when a new one arrives first', async ({ page }) => {
  const { queue, writes } = await setup(page);
  await page.goto('/dispensing');
  const details = page.getByRole('region', { name: 'Chi tiết đơn thuốc' });
  await expect(details.getByText('RX-101')).toBeVisible();
  queue.unshift({ ...queue[1], prescriptionId: 99 });
  await page.getByTitle('Tải lại dữ liệu').click();
  await expect(page.getByRole('button', { name: /RX-99 / })).toBeVisible();
  await expect(details.getByText('RX-101')).toBeVisible();
  expect(writes).toEqual([]);
});

for (const width of [360, 639, 1024, 1440]) {
  test(`pharmacy pages fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await setup(page);
    for (const path of ['import-history', 'dispensing']) {
      await page.goto('/' + path);
      await expect(page.getByRole('main').getByText('Thuốc A', { exact: true }).first()).toBeVisible();
      if (path === 'dispensing') {
        await page.getByRole('button', { name: /RX-102/ }).click();
        await expect(page.getByText('PR-102')).toBeVisible();
      }
      expect(await page.getByRole('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.locator('main table, main td, main input, main select, main [role="group"] button').evaluateAll(
        els => els.filter(el => el.getBoundingClientRect().right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)
          .map(el => el.textContent.slice(0, 60)))).toEqual([]);
    }
  });
}
