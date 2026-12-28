import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

const tabs = [
  { label: /Lab Tests/, path: 'lab-tests', id: 'labTestId', name: 'labTestName' },
  { label: /Medical Services/, path: 'medical-services', id: 'medServiceId', name: 'medicalServiceName' },
  { label: /Consultation Fees/, path: 'consultation-fees', id: 'feeId', name: 'feeName' },
];

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'ADMIN');
  await page.route('**/api/specialties', (route) => route.fulfill({ json: [] }));
  for (const tab of tabs) {
    await page.route(`**/api/${tab.path}`, (route) => route.fulfill({
      json: ['10', '2', '1'].map((id) => ({
        [tab.id]: id, [tab.name]: `UAT ${id}`, feeCode: `FEE_${id}`, price: 100000,
        active: id !== '2',
      })),
    }));
  }
});

for (const tab of tabs) {
  test(`orders ${tab.path} numerically after loading and filtering`, async ({ page }) => {
    await page.goto('/price-management');
    await page.getByRole('button', { name: tab.label }).click();
    const ids = page.locator('tbody tr td:first-child');
    await expect(ids).toHaveText(['1', '2', '10']);
    await page.getByRole('combobox').selectOption('ACTIVE');
    await expect(ids).toHaveText(['1', '10']);
  });
}
