import { expect, test } from '@playwright/test';
import { mockSession } from './session.mjs';

const record = { medicalRecordId: 11, status: 'DRAFT', appointmentDate: '2026-12-20', doctorName: 'Nguyễn An' };
const lab = { labTestRequestId: 7, medRecordId: 11, items: [{ labTestName: 'Đường huyết' }] };
const service = { medServiceRequestId: 7, medRecordId: 11, items: [{ medicalServiceName: 'Chụp X-quang' }] };
const success = data => ({ json: { success: true, message: 'Success', data } });

test('patients can follow lab and service orders independently during the visit', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.clock.install();
  const visit = { ...record };
  let labOrder;
  let serviceOrder;
  const resultReads = [];
  await page.route('**/api/medical-records', route => route.fulfill({ json: [visit] }));
  await page.route('**/api/lab-test-requests/medical-record/11', route =>
    route.fulfill(success(labOrder ? [labOrder] : [])));
  await page.route('**/api/medical-service-requests?*', route => {
    expect(new URL(route.request().url()).searchParams.get('medRecordId')).toBe('11');
    return route.fulfill(success({ content: serviceOrder ? [serviceOrder] : [], totalPages: 1 }));
  });
  await page.route('**/api/*-requests/7/results', route => {
    const isLab = route.request().url().includes('/lab-test-requests/');
    resultReads.push(isLab ? 'lab' : 'service');
    return route.fulfill(success({ resultData: isLab ? '5 mmol/L' : 'Kết luận X-quang' }));
  });
  await page.goto('/patient/lab-tests');
  await expect(page.getByText(/Bạn chưa có chỉ định/)).toBeVisible();

  labOrder = { ...lab, status: 'NOT_COLLECTED', paymentStatus: 'UNPAID' };
  serviceOrder = { ...service, status: 'NOT_COLLECTED', paymentStatus: 'UNPAID' };
  await page.clock.fastForward(16_000);
  const visitToggle = page.getByRole('button', { name: 'Hồ sơ khám ngày 20/12/2026' });
  await expect(visitToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(visitToggle.locator('time')).toHaveCSS('font-weight', '700');
  await expect(visitToggle).not.toContainText('#11');
  await expect(visitToggle).toContainText('0/2 có kết quả');
  await expect(page.getByText('Đường huyết')).toBeHidden();
  await expect(page.getByText('Chụp X-quang')).toBeHidden();
  await visitToggle.click();
  await expect(page.getByRole('heading', { name: 'Đường huyết' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chụp X-quang' })).toBeVisible();
  await expect(page.getByText('Chờ thanh toán', { exact: true })).toHaveCount(2);
  const labToggle = page.getByRole('button', { name: /Đường huyết/ });
  const serviceToggle = page.getByRole('button', { name: /Chụp X-quang/ });
  const labStep = page.getByRole('list', { name: 'Tiến độ Đường huyết' }).locator('[aria-current="step"]');
  await expect(labToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(labStep).toBeHidden();
  await labToggle.click();
  await expect(labStep).toHaveText('Thanh toán');
  await expect(serviceToggle).toHaveAttribute('aria-expanded', 'false');
  await serviceToggle.press('Enter');
  await expect(page.getByRole('list', { name: 'Tiến độ Chụp X-quang' })).toBeVisible();
  await serviceToggle.press('Space');
  await expect(page.getByRole('list', { name: 'Tiến độ Chụp X-quang' })).toBeHidden();
  await expect(labToggle).toHaveAttribute('aria-expanded', 'true');
  const pdf = page.getByRole('button', { name: 'Tải PDF' });
  await expect(pdf).toHaveCount(0);

  visit.status = 'IN_PROGRESS';
  labOrder.paymentStatus = serviceOrder.paymentStatus = 'PAID';
  await page.clock.fastForward(16_000);
  await expect(page.getByText('Chờ lấy mẫu', { exact: true })).toBeVisible();
  await expect(page.getByText('Chờ thực hiện', { exact: true })).toBeVisible();
  await expect(labStep).toHaveText('Lấy mẫu');

  labOrder.status = serviceOrder.status = 'SAMPLE_COLLECTED';
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ws-update', { detail: { type: 'LAB_TEST_UPDATE' } })));
  await expect(page.getByText('Đã lấy mẫu', { exact: true })).toBeVisible();
  await expect(page.getByText('Đang thực hiện', { exact: true })).toBeVisible();
  await expect(labStep).toHaveText('Trả kết quả');
  await expect(pdf).toHaveCount(0);
  expect(resultReads).toEqual([]);

  labOrder.status = 'RESULT_AVAILABLE';
  await page.clock.fastForward(16_000);
  await expect(visitToggle).toContainText('1/2 có kết quả');
  await expect(visitToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('5 mmol/L')).toBeVisible();
  await expect(page.getByText('Đang thực hiện', { exact: true })).toBeVisible();
  await expect(pdf).toHaveCount(1);
  expect(resultReads).not.toContain('service');

  serviceOrder.status = 'RESULT_AVAILABLE';
  visit.status = 'COMPLETED';
  await page.clock.fastForward(16_000);
  await expect(visitToggle).toContainText('2/2 có kết quả');
  await expect(serviceToggle).toContainText('Đã có kết quả');
  await expect(serviceToggle).toHaveAttribute('aria-expanded', 'false');
  expect(resultReads).not.toContain('service');
  await expect(pdf).toHaveCount(1);
  await serviceToggle.click();
  await expect(page.getByText('Kết luận X-quang')).toBeVisible();
  await expect(pdf).toHaveCount(2);
  await labToggle.click();
  await expect(page.getByText('5 mmol/L')).toBeHidden();
  await expect(page.getByText('Kết luận X-quang')).toBeVisible();
  await expect(pdf).toHaveCount(1);
  await visitToggle.click();
  await expect(visitToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(serviceToggle).toBeHidden();
  await expect(page.getByText('Kết luận X-quang')).toBeHidden();
  await expect(pdf).toHaveCount(0);
});

test('a filtered visit includes every service page and preserves results from closed visits', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.route('**/api/medical-records', route => route.fulfill({
    json: [{ ...record, status: 'IN_PROGRESS' }, { medicalRecordId: 12, status: 'LOCKED' }],
  }));
  await page.route('**/api/lab-test-requests/medical-record/*', route => {
    const closed = route.request().url().endsWith('/12');
    return route.fulfill(success(closed ? [{ ...lab, medRecordId: 12, status: 'RESULT_AVAILABLE' }] : []));
  });
  await page.route('**/api/lab-test-requests/7/results', route => route.fulfill(success({ resultData: '4 mmol/L' })));
  await page.route('**/api/medical-service-requests?*', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('medRecordId') === '12') return route.fulfill(success({ content: [], totalPages: 0 }));
    const second = params.get('page') === '1';
    const item = { ...service, paymentStatus: 'PAID', status: 'NOT_COLLECTED' };
    if (second) Object.assign(item, { medServiceRequestId: 8, items: [{ medicalServiceName: 'Siêu âm' }] });
    return route.fulfill(success({ content: [item], totalPages: 2 }));
  });
  await page.goto('/patient/lab-tests?recordId=11');
  const first = page.getByRole('button', { name: 'Hồ sơ khám ngày 20/12/2026' });
  const second = page.getByRole('button', { name: 'Hồ sơ khám 1/1 có kết quả' });
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(second).toHaveCount(0);
  await first.click();
  await expect(page.getByText('Chụp X-quang')).toBeVisible();
  await expect(page.getByText('Siêu âm')).toBeVisible();
  await expect(page.getByText('4 mmol/L')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tất cả dịch vụ' }).click();
  await expect(second).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Đường huyết')).toBeHidden();
  await second.press('Enter');
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Siêu âm')).toBeHidden();
  await page.getByRole('button', { name: /Đường huyết/ }).click();
  await expect(page.getByText('4 mmol/L')).toBeVisible();
  await first.press('Space');
  await expect(page.getByText('Siêu âm')).toBeVisible();
  await expect(page.getByText('4 mmol/L')).toBeHidden();
  await expect(second).toHaveAttribute('aria-expanded', 'false');
});

test('an unrelated record ID in the URL is never used to fetch orders', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.route('**/api/medical-records', route => route.fulfill({ json: [record] }));
  const reads = [];
  page.on('request', request => {
    if (request.url().includes('-requests')) reads.push(request.url());
  });
  await page.goto('/patient/lab-tests?recordId=99');
  await expect(page.getByText('Không tìm thấy chỉ định nào cho hồ sơ này.')).toBeVisible();
  expect(reads).toEqual([]);
});

test('partial errors keep other orders visible and never move a result back to waiting', async ({ page }) => {
  await mockSession(page, 'PATIENT');
  await page.route('**/api/medical-records', route => route.fulfill({ json: [{ ...record, status: 'IN_PROGRESS' }] }));
  await page.route('**/api/lab-test-requests/medical-record/11', route =>
    route.fulfill(success([{ ...lab, status: 'RESULT_AVAILABLE', paymentStatus: 'PAID' }])));
  await page.route('**/api/lab-test-requests/7/results', route => route.fulfill({ status: 503 }));
  await page.route('**/api/medical-service-requests?*', route => route.fulfill({ status: 503 }));
  await page.goto('/patient/lab-tests');
  await expect(page.getByText(/Chưa tải được đầy đủ chỉ định/)).toBeVisible();
  await page.getByRole('button', { name: /Hồ sơ khám ngày .*Chưa tải đủ/ }).click();
  await page.getByRole('button', { name: /Đường huyết/ }).click();
  await expect(page.getByText(/Chưa tải được nội dung kết quả/)).toBeVisible();
  await expect(page.getByText('Đã có kết quả', { exact: true })).toBeVisible();
  await expect(page.getByText('Chờ lấy mẫu')).toHaveCount(0);

  await page.route('**/api/lab-test-requests/7/results', route => route.fulfill(success({ resultData: '5 mmol/L' })));
  await page.getByRole('alert').filter({ hasText: 'nội dung kết quả' }).getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('5 mmol/L')).toBeVisible();
});
