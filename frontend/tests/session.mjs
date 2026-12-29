export async function mockSession(page, role) {
  await page.addInitScript((userRole) => {
    localStorage.setItem('role', userRole);
    localStorage.setItem('token', 'uat-test-token');
  }, role);
  await page.route('**/api/**', (route) => route.fulfill({ status: 404 }));
  await page.route('**/api/accounts/me', (route) => route.fulfill({
    json: { fullName: 'HMS UAT', roleName: role },
  }));
}
