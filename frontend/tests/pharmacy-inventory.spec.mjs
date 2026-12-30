import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

const medicines = [
  ['Amoxicillin 500mg', 'Amoxicillin'],
  ['Apicystin 500', 'L-cystine'],
  ['Cetirizine 10mg', 'Cetirizine Hydrochloride'],
  ['Decolgen Forte', 'Paracetamol, Phenylephrine, Chlorpheniramine'],
  ['EmZinc', 'Kẽm Acetate 20mg'],
  ['Ibuprofen 400mg', 'Ibuprofen'],
  ['Panadol Extra', 'Paracetamol, Caffeine'],
  ['Paracetamol 500mg', 'Paracetamol'],
  ['Salbutamol 2mg', 'Salbutamol'],
  ['Venrutine', 'Rutin 500 mg và Vitamin C (Acid ascorbic) 100 mg'],
  ['Vitamin C 500mg', 'Acid Ascorbic'],
].map(([medicineName, activeIngredient], i) => ({
  medicineId: i + 1, medicineName, activeIngredient, sellingPrice: 5000, unit: 'Viên', active: true,
}));

const lots = medicines.map(({ medicineId }, i) => ({
  medicineId, medicineLotId: medicineId, quantity: 100, importPrice: 3000, active: true,
  lotNumber: 'DEMO-' + medicineId,
  expiryDate: '2028-' + ['08-05', '11-04', '02-19', '10-12', '09-07', '06-01', '10-09', '10-21', '12-14', '11-05', '09-03'][i],
}));
lots.push(
  { ...lots[0], medicineLotId: 12, quantity: 190, lotNumber: 'LOT-01', expiryDate: '2027-01-01' },
  { ...lots[4], medicineLotId: 13, quantity: 40000, lotNumber: 'LOT-02', expiryDate: '2028-11-30' },
  { ...lots[0], medicineLotId: 14, quantity: 800, lotNumber: 'LOT-03', active: false },
);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-30T05:00:00Z'));
  await mockSession(page, 'PHARMACIST');
  await page.route('**/api/medicines', route => route.fulfill({ json: medicines }));
  await page.route('**/api/medicine-lots', route => route.fulfill({ json: lots }));
  await page.goto('/pharmacy-inventory');
  await expect(page.getByText('Amoxicillin 500mg', { exact: true })).toBeVisible();
});

for (const width of [390, 639, 1024, 1440]) {
  test(`inventory and lot controls fit at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 639 ? 621 : 900 });
    const main = page.getByRole('main');
    const checkWidth = async () => {
      expect(await main.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await main.locator('button, td, input, select').evaluateAll(elements =>
        elements.filter(el => el.getBoundingClientRect().right > window.innerWidth + 1)
          .map(el => el.outerHTML.slice(0, 100)))).toEqual([]);
    };
    await expect(page.getByText('Amoxicillin 500mg', { exact: true })).toBeInViewport();
    await checkWidth();
    await page.screenshot({ path: testInfo.outputPath('inventory.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Chi tiết lô thuốc Amoxicillin 500mg' }).click();
    await expect(page.getByText('LOT-01')).toBeVisible();
    await expect(page.getByText('LOT-03')).toHaveCount(0);
    await checkWidth();
    await page.screenshot({ path: testInfo.outputPath('lots.png'), animations: 'disabled' });
    await page.getByText('Nhập thêm lô').click();
    await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue('1');
    await checkWidth();
    await page.screenshot({ path: testInfo.outputPath('import.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}

test('filters near expiry, resets empty search and sorts available stock', async ({ page }) => {
  const table = page.getByRole('table', { name: 'Danh mục thuốc' });
  await page.getByRole('button', { name: /Sắp hết hạn/ }).click();
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('290');
  await page.getByRole('button', { name: /Tồn kho thấp/ }).click();
  await expect(page.getByText('Xóa bộ lọc')).toBeVisible();
  await page.getByText('Xóa bộ lọc').click();
  await page.getByLabel('Tìm theo tên thuốc hoặc hoạt chất').fill('caffeine');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('Panadol Extra');
  await page.getByLabel('Xóa tìm kiếm').click();
  await table.getByText('Tồn khả dụng').click();
  await table.getByText('Tồn khả dụng').click();
  await expect(table.locator('tbody tr').first()).toContainText('EmZinc');
});

test('validates the dates before sending an import for the selected medicine', async ({ page }) => {
  const imports = [];
  await page.route('**/api/medicine-lots', route => {
    if (route.request().method() === 'POST') imports.push(route.request().postDataJSON());
    return route.fulfill({ json: lots });
  });
  await page.getByRole('button', { name: 'Nhập lô thuốc', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('combobox').selectOption('2');
  await form.getByLabel('Số lô').fill('ABC-01');
  await form.getByLabel('Ngày sản xuất').fill('2026-12-30');
  await form.getByLabel('Hạn sử dụng').fill('2026-12-30');
  await form.getByLabel('Số lượng nhập').fill('100');
  await form.getByLabel('Giá nhập').fill('3000');
  await expect(form.getByText('300.000 đ')).toBeVisible();
  await form.getByText('Xác nhận nhập lô').click();
  await expect(form.getByRole('alert')).toHaveText('Hạn dùng phải nằm sau ngày sản xuất');
  expect(imports).toEqual([]);
  await form.getByLabel('Hạn sử dụng').fill('2028-11-04');
  await form.getByText('Xác nhận nhập lô').click();
  await expect(form).toHaveCount(0);
  expect(imports).toEqual([{
    medicineId: 2, lotNumber: 'ABC-01', manufacturingDate: '2026-12-30',
    expiryDate: '2028-11-04', quantity: 100, importPrice: 3000,
  }]);
});

test('changes the sale price without changing the medicine or lot details', async ({ page }) => {
  let update;
  await page.route('**/api/medicines/1', route => {
    update = route.request().postDataJSON();
    return route.fulfill({ json: update });
  });
  await page.getByTitle('Chỉnh sửa thông tin thuốc').first().click();
  await page.getByLabel('Giá bán (VNĐ)').fill('6200');
  await page.getByText('Lưu thay đổi').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(update).toEqual({
    medicineName: 'Amoxicillin 500mg', activeIngredient: 'Amoxicillin', unit: 'Viên', sellingPrice: 6200,
  });
});
