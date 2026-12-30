import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

const doctors = [
  { doctorId: 11, fullName: 'Bác sĩ Nội', specialtyId: 2, specialtyName: 'Nội' },
  { doctorId: 12, fullName: 'Bác sĩ Ngoại', specialtyId: 3, specialtyName: 'Ngoại' },
  { doctorId: 13, fullName: 'Bác sĩ Chưa phân khoa', specialtyId: null, specialtyName: null },
];
const rooms = [
  { roomId: 21, roomCode: 'PK-21', specialtyId: 2, specialtyName: 'Nội' },
  { roomId: 22, roomCode: 'PK-22', specialtyId: 3, specialtyName: 'Ngoại' },
  { roomId: 23, roomCode: 'PK-23', specialtyId: null, specialtyName: null },
  { roomId: 24, roomCode: 'PK-24', specialtyId: 4, specialtyName: 'Mắt' },
  { roomId: 25, roomCode: 'PK-25', specialtyId: 2, specialtyName: 'Nội' },
];

function openMorningSlot(page, roomCode) {
  return page.getByRole('row', { name: new RegExp(roomCode) })
    .getByText('Sáng', { exact: true }).first().click();
}

test.beforeEach(async ({ page }) => {
  await mockSession(page, 'RECEPTIONIST');
  await page.clock.setFixedTime(new Date('2026-12-28T09:00:00'));
  await page.route('**/api/doctors?*', (route) => route.fulfill({ json: { content: doctors } }));
  await page.route('**/api/rooms', (route) => route.fulfill({ json: rooms }));
  await page.route('**/api/doctor-schedules?*', (route) => route.fulfill({ json: [] }));
});

test('filters by room specialty, resets search and handles empty rooms', async ({ page }) => {
  await page.goto('/schedule');
  const heading = page.getByRole('heading', { name: 'Phân công Bác sĩ' });
  const search = page.getByPlaceholder('Tìm kiếm bác sĩ...');
  const close = heading.locator('xpath=../../..').getByRole('button');
  await openMorningSlot(page, 'PK-21');
  await expect(page.getByRole('button', { name: /Bác sĩ Nội/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Bác sĩ Ngoại|Bác sĩ Chưa phân khoa/ })).toHaveCount(0);
  await search.fill('11');
  await expect(page.getByRole('button', { name: /Bác sĩ Nội/ })).toBeVisible();
  await close.click();

  await openMorningSlot(page, 'PK-22');
  await expect(search).toHaveValue('');
  await expect(page.getByRole('button', { name: /Bác sĩ Ngoại/ })).toBeVisible();
  await close.click();

  await openMorningSlot(page, 'PK-23');
  await expect(page.getByText('Phòng chưa được gán chuyên khoa')).toBeVisible();
  await expect(page.getByRole('button', { name: /Bác sĩ Nội|Bác sĩ Ngoại|Bác sĩ Chưa phân khoa/ })).toHaveCount(0);
  await close.click();

  await openMorningSlot(page, 'PK-24');
  await expect(page.getByText('Không tìm thấy bác sĩ phù hợp')).toBeVisible();
});

test('keeps the duplicate shift check across rooms', async ({ page }) => {
  await page.goto('/schedule');
  await openMorningSlot(page, 'PK-21');
  await page.getByRole('button', { name: /Bác sĩ Nội/ }).click();
  await expect(page.getByRole('row', { name: /PK-21/ }).getByText('Chờ lưu')).toBeVisible();

  await openMorningSlot(page, 'PK-25');
  await page.getByRole('button', { name: /Bác sĩ Nội/ }).click();
  await expect(page.getByText('Bác sĩ này đã có lịch trực trong ca này!')).toBeVisible();
  await expect(page.getByRole('row', { name: /PK-25/ }).getByText('Chờ lưu')).toHaveCount(0);
});
