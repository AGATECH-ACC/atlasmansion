import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// All password updates and verification emails are intercepted. No account is changed.
const base = process.env.TEST_BASE ?? 'http://127.0.0.1:3001';
if (!process.env.TEST_PASSWORD) throw new Error('Provide TEST_PASSWORD for the existing test login.');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));
let updateCount = 0, codeCount = 0, mode = 'wrong', user;
const testPassword = 'Sample-test-only-2026!';
await page.route('**/auth/v1/user', async route => {
  if (route.request().method() === 'GET') return route.continue();
  assert.equal(route.request().method(), 'PUT');
  updateCount++;
  const payload = route.request().postDataJSON();
  assert.equal(payload.current_password, 'Previous-test-only!');
  assert.equal(payload.password, testPassword);
  if (mode === 'network') return route.abort('failed');
  if (mode === 'success') {
    assert.equal(payload.nonce, '123456');
    return route.fulfill({ status: 200, json: user });
  }
  const errors = {
    wrong: ['invalid_credentials', 'Invalid credentials'],
    weak: ['weak_password', 'Password should contain an uppercase character and a number.'],
    reauth: ['reauthentication_needed', 'Reauthentication required'],
    expired: ['reauthentication_not_valid', 'Invalid nonce'],
    session: ['session_expired', 'Session expired']
  };
  const [code, msg] = errors[mode];
  await route.fulfill({ status: 422, headers: { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'X-Supabase-Api-Version' }, json: { code, msg } });
});
await page.route('**/auth/v1/reauthenticate', async route => {
  codeCount++;
  await route.fulfill({ status: 200, json: {} });
});
try {
  await page.goto(base + '/login');
  await page.getByLabel('Email address', { exact: true }).fill(process.env.TEST_EMAIL ?? 'tanchishiong000@gmail.com');
  await page.getByLabel('Password', { exact: true }).fill(process.env.TEST_PASSWORD);
  const login = page.waitForResponse(r => r.url().includes('/auth/v1/token') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Continue to workspace' }).click();
  user = (await (await login).json()).user;
  assert.ok(user?.id);
  await page.waitForURL('**/company-dashboard');
  await page.getByRole('button', { name: /Account menu for/ }).click();
  await page.getByRole('menuitem', { name: 'View profile' }).click();
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  const current = page.getByLabel('Current password', { exact: true });
  const password = page.getByLabel('New password', { exact: true });
  const confirm = page.getByLabel('Confirm new password', { exact: true });
  const update = page.getByRole('button', { name: 'Update password', exact: true });
  const alert = page.getByRole('alert');
  await update.click(); await alert.filter({ hasText: 'Enter your current password.' }).waitFor();
  await current.fill('Previous-test-only!'); await password.fill('short'); await confirm.fill('short');
  await update.click(); await alert.filter({ hasText: 'at least 8' }).waitFor();
  await password.fill(testPassword); await confirm.fill('different');
  await update.click(); await alert.filter({ hasText: 'do not match' }).waitFor();
  assert.equal(updateCount, 0);
  await confirm.fill(testPassword);
  await page.getByLabel('Show passwords', { exact: true }).check(); assert.equal(await password.getAttribute('type'), 'text');
  await page.getByLabel('Show passwords', { exact: true }).uncheck();
  for (const width of [320, 393, 1440]) {
    await page.setViewportSize({ width, height: 852 });
    const dialog = page.getByRole('dialog');
    const dimensions = await dialog.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    assert.ok(dimensions.scroll <= dimensions.width + 1, `Horizontal overflow at ${width}`);
    await password.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `output/profile-password/${base.includes('127.0.0.1') ? 'local' : 'live'}-${width}.png` });
  }
  await update.click(); await alert.filter({ hasText: 'current password is incorrect' }).waitFor();
  mode = 'weak'; await update.click(); await alert.filter({ hasText: 'uppercase character' }).waitFor();
  mode = 'network'; await update.click(); await alert.filter({ hasText: /Failed to fetch|fetch|connection/i }).waitFor();
  mode = 'session'; await update.click(); await alert.filter({ hasText: 'session has expired' }).waitFor();
  mode = 'reauth'; await update.click(); await alert.filter({ hasText: 'Verify your account' }).waitFor();
  const beforeEmptyCode = updateCount;
  await update.click(); await alert.filter({ hasText: 'Enter your verification code' }).waitFor(); assert.equal(updateCount, beforeEmptyCode);
  await page.getByRole('button', { name: 'Send verification code' }).click();
  await page.getByRole('status').filter({ hasText: 'Verification code sent' }).waitFor(); assert.equal(codeCount, 1);
  await page.getByLabel('Verification code', { exact: true }).fill('123456');
  mode = 'expired'; await update.click(); await alert.filter({ hasText: 'invalid or expired' }).waitFor();
  mode = 'success'; await update.click();
  await page.getByRole('status').filter({ hasText: 'Password changed successfully' }).waitFor();
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  assert.equal(await password.inputValue(), ''); assert.equal(await current.inputValue(), ''); assert.equal(await confirm.inputValue(), '');
  await current.fill('discarded'); await page.getByRole('button', { name: 'Close profile', exact: true }).click();
  await page.getByRole('button', { name: /Account menu for/ }).click();
  await page.getByRole('menuitem', { name: 'View profile' }).click();
  await page.getByRole('button', { name: 'Change password', exact: true }).click(); assert.equal(await current.inputValue(), '');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ base, widths: [320, 393, 1440], validation: 'passed', errors: 'passed', verificationCode: 'passed', successAndClearing: 'passed', updateCount, codeCount, actualPasswordChanges: 0, actualEmails: 0 }));
} finally { await browser.close(); }
