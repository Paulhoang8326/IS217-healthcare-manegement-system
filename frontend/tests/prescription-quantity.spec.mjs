import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'DOCTOR');
  await page.route('**/api/medical-records?*', route => route.fulfill({
    json: [{ medicalRecordId: 7, status: 'COMPLETED', patientName: 'UAT Patient' }],
  }));
  await page.route('**/api/medicines', route => route.fulfill({
    json: [{ medicineId: 1, medicineName: 'Amoxicillin 500mg', activeIngredient: 'Amoxicillin', unit: 'Viên' }],
  }));
  await page.route('**/api/medicine-lots?medicineId=1', route => route.fulfill({
    json: [{ quantity: 200, expiryDate: '2099-12-31', active: true }],
  }));
  await page.goto('/doctor/prescription?medicalRecordId=7');
  await page.getByRole('combobox', { name: 'Chọn biệt dược' }).selectOption('1');
  await expect(page.getByText(/Số lượng tồn thực tế: 200/)).toBeVisible();
});

test('calculates, resets and submits the quantity from the three dosing fields', async ({ page }) => {
  const quantity = page.getByLabel(/Số lượng phát/);
  await expect(quantity).toHaveValue('14');
  await expect(quantity).not.toBeEditable();
  await page.getByLabel(/Liều dùng/).fill('2');
  await expect(quantity).toHaveValue('28');
  await page.getByLabel(/Tần suất/).fill('3');
  await expect(quantity).toHaveValue('42');
  await page.getByLabel(/Thời gian uống/).fill('5');
  await expect(quantity).toHaveValue('30');

  await page.getByRole('button', { name: 'Thêm vào toa' }).click();
  await expect(page.getByText('SL: 30', { exact: true })).toBeVisible();
  await expect(quantity).toHaveValue('14');

  await page.route('**/api/prescriptions', route => route.fulfill({
    json: { details: [{
      ...route.request().postDataJSON().details[0], prescriptionDetailId: 8, medicineName: 'Amoxicillin 500mg',
    }] },
  }));
  const submitted = page.waitForRequest('**/api/prescriptions');
  await page.getByRole('button', { name: 'Gửi đơn thuốc' }).click();
  expect((await submitted).postDataJSON().details).toMatchObject([{
    medicineId: 1, dosage: '2 viên', frequency: 'Ngày 3 lần', duration: '5 ngày', quantity: 30,
  }]);
  await expect(page.getByText(/Bệnh nhân đã được kê đơn/)).toBeVisible();
  await expect(page.getByText('SL: 30', { exact: true })).toBeVisible();
});

test('blocks invalid totals and checks the calculated quantity against stock', async ({ page }) => {
  const add = page.getByRole('button', { name: 'Thêm vào toa' });
  const quantity = page.getByLabel(/Số lượng phát/);
  const dose = page.getByLabel(/Liều dùng/);
  const frequency = page.getByLabel(/Tần suất/);
  const days = page.getByLabel(/Thời gian uống/);
  await days.fill('');
  await expect(quantity).toHaveValue('');
  await expect(add).toBeDisabled();
  await days.fill('7');
  await dose.fill('0.5');
  await expect(quantity).toHaveValue('7');
  await frequency.fill('1');
  await expect(add).toBeDisabled();
  await dose.fill('2');
  await frequency.fill('0');
  await expect(add).toBeDisabled();
  await frequency.fill('2');
  await days.fill('51');
  await add.click();
  await expect(page.getByText(/Số lượng kê đơn \(204\) vượt quá tồn kho khả dụng \(200\)/)).toBeVisible();
  await expect(page.getByText(/Toa thuốc rỗng/)).toBeVisible();
  await days.fill('50');
  await add.click();
  await expect(page.getByText('SL: 200', { exact: true })).toBeVisible();
});
