import { expect, test } from '@playwright/test';
import { CREDENTIALS } from './helpers';

test.describe('Alur Autentikasi PRIMA', () => {
  test('redirect ke /login saat mengakses /services tanpa sesi', async ({ page }) => {
    await page.goto('/services');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Masuk ke Konsol PRIMA' })).toBeVisible();
  });

  test('validasi form client-side menampilkan role="alert" untuk input kosong dan tidak valid', async ({
    page,
  }) => {
    await page.goto('/login');

    // Submit kosong -> validasi username & password
    await page.getByRole('button', { name: 'Masuk ke Konsol' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Username 3-50 karakter' }),
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Password wajib diisi.' }),
    ).toBeVisible();

    // Format username tidak valid (karakter terlarang)
    await page.getByLabel('Username').fill('ab!');
    await page.getByLabel('Password', { exact: true }).fill('12345678');
    await page.getByRole('button', { name: 'Masuk ke Konsol' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Username 3-50 karakter' }),
    ).toBeVisible();

    // Username valid tapi password kosong
    await page.getByLabel('Username').fill(CREDENTIALS.admin.username);
    await page.getByLabel('Password', { exact: true }).fill('');
    await page.getByRole('button', { name: 'Masuk ke Konsol' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Password wajib diisi.' }),
    ).toBeVisible();
  });

  test('password salah menampilkan pesan error server pada role="alert"', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(CREDENTIALS.admin.username);
    await page.getByLabel('Password', { exact: true }).fill('PasswordSalah123!');

    const loginResPromise = page.waitForResponse(
      (res) => res.url().includes('/auth/login') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Masuk ke Konsol' }).click();
    const loginRes = await loginResPromise;
    expect(loginRes.status()).toBe(401);

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('login valid bertahan setelah reload (HttpOnly cookie) dan logout menghapus sesi', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(CREDENTIALS.admin.username);
    await page.getByLabel('Password', { exact: true }).fill(CREDENTIALS.admin.password);

    const loginResPromise = page.waitForResponse(
      (res) => res.url().includes('/auth/login') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Masuk ke Konsol' }).click();
    const loginRes = await loginResPromise;
    expect(loginRes.ok()).toBeTruthy();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Ringkasan Kesehatan Layanan' })).toBeVisible();

    // Reload halaman -> sesi tetap aktif melalui HttpOnly cookie
    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Ringkasan Kesehatan Layanan' })).toBeVisible();

    // Logout -> kembali ke /login
    const logoutResPromise = page.waitForResponse(
      (res) => res.url().includes('/auth/logout') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Keluar dari akun' }).click();
    await logoutResPromise;

    await expect(page).toHaveURL(/\/login$/);

    // Akses ulang dashboard tanpa sesi -> redirect ke /login
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });
});
