import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'ADMIN');
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  const staff = [
    { accountId: 123, email: 'doctor@test.vn', fullName: 'Đặng Ánh', roleName: 'DOCTOR', roleId: 2, isActive: 1 },
    { accountId: 1, email: 'admin@test.vn', fullName: 'Dương An', roleName: 'ADMIN', roleId: 1, isActive: 1 },
  ];
  await page.route('**/api/accounts/me', route => route.fulfill({
    json: { ...staff[1], fullName: 'Chưa cập nhật', actorId: null },
  }));
  await page.route('**/api/administrators/me', route => {
    if (route.request().method() === 'PUT') staff[1].fullName = route.request().postDataJSON().fullName;
    return route.fulfill({ json: { ...staff[1], administratorId: 42 } });
  });
  await page.route('**/api/accounts/staff/1', route => {
    staff[1] = { ...staff[1], ...route.request().postDataJSON() };
    return route.fulfill({ json: staff[1] });
  });
  await page.route('**/api/accounts/staff', route => route.fulfill({ json: staff }));
  await page.route('**/api/roles', route => route.fulfill({ json: [
    { roleName: 'ADMIN', roleId: 1 }, { roleName: 'DOCTOR', roleId: 2 },
  ] }));
  await page.route('**/api/accounts/staff/123', async route => {
    const data = route.request().postDataJSON();
    if (data.email === staff[1].email) return route.fulfill({ status: 409, body: 'Email already exists' });
    staff[0] = { ...staff[0], ...data };
    await route.fulfill({ json: staff[0] });
  });
  await page.goto('/staff');
});

test('sorts Vietnamese names in both directions and searches name, email and ID', async ({ page }) => {
  const rows = page.locator('tbody tr');
  await expect(rows.first()).toContainText('Dương An');
  await page.getByRole('button', { name: 'Nhân viên' }).click();
  await expect(rows.first()).toContainText('Đặng Ánh');
  const search = page.getByRole('searchbox', { name: 'Tìm nhân sự' });
  for (const query of ['  DANG   ANH ', 'DOCTOR@', '123']) {
    await search.fill(query);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Đặng Ánh');
  }
  await search.fill('unknown');
  await expect(rows.first()).toContainText('Không tìm thấy nhân sự phù hợp');
  await search.clear();
  await expect(rows).toHaveCount(2);
});

test('renaming a filtered employee updates the sorted list and survives reload', async ({ page }) => {
  await page.getByRole('searchbox').fill('dang');
  await page.getByTitle('Chỉnh sửa').click();
  await page.getByLabel('Họ và tên nhân viên').fill('An Bình');
  const request = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('/api/accounts/staff/123'));
  await page.getByRole('button', { name: 'Cập nhật ngay' }).click();
  await expect(page.locator('tbody tr').first()).toContainText('An Bình');
  expect((await request).postDataJSON()).toEqual({
    email: 'doctor@test.vn', roleId: 2, fullName: 'An Bình', isActive: 1,
  });
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.locator('header')).toContainText('Dương An');
  await page.reload();
  await expect(page.locator('tbody tr').first()).toContainText('An Bình');
});

test('the signed-in administrator name and initials update immediately and survive reload', async ({ page }) => {
  const header = page.locator('header');
  await expect(header).toContainText('Dương An');
  await page.getByRole('row').filter({ hasText: 'admin@test.vn' }).getByTitle('Chỉnh sửa').click();
  await page.getByLabel('Họ và tên nhân viên').fill('Trần Minh Hà');
  await expect(header).toContainText('Dương An');
  await page.getByRole('button', { name: 'Cập nhật ngay' }).click();
  await expect(header).toContainText('Trần Minh Hà');
  await expect(header.getByText('TM', { exact: true })).toBeVisible();
  await page.reload();
  await expect(header).toContainText('Trần Minh Hà');
});

test('saving the administrator profile updates the header', async ({ page }) => {
  await page.goto('/profile');
  await page.locator('form input[value="Dương An"]').fill('Lê Hà');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.locator('header')).toContainText('Lê Hà');
});

test('keeps the form open and the original name on a failed update', async ({ page }) => {
  await page.getByRole('row').filter({ hasText: 'Đặng Ánh' }).getByTitle('Chỉnh sửa').click();
  await page.getByLabel('Họ và tên nhân viên').fill('An Bình');
  await page.locator('input[name=email]').fill('admin@test.vn');
  await page.getByRole('button', { name: 'Cập nhật ngay' }).click();
  await expect(page.getByText('Email already exists')).toBeVisible();
  await expect(page.getByLabel('Họ và tên nhân viên')).toHaveValue('An Bình');
  await expect(page.locator('tbody')).toContainText('Đặng Ánh');
});
