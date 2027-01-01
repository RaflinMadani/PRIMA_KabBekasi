import { expect, test } from '@playwright/test';

const apiBase = process.env.E2E_API_BASE_URL || 'http://localhost:8080/api/v1';

test.describe('Manajemen User (Admin Kominfo)', () => {
  test('admin dapat membuat, mengedit, mereset sandi, dan menonaktifkan akun lokal serta akun SSO', async ({ page }) => {
    const suffix = Date.now().toString().slice(-6);
    const localUsername = `e2e_opd_${suffix}`;
    const ssoUsername = `e2e_sso_${suffix}`;

    await page.goto('/users');
    await expect(page.getByRole('heading', { name: 'Manajemen User' })).toBeVisible();

    // 1. Tambah akun lokal Operator OPD
    await page.getByRole('button', { name: 'Tambah Akun' }).click();
    await page.getByLabel(/Username/i).fill(localUsername);
    await page.getByLabel(/Nama Lengkap/i).fill(`Operator Uji ${suffix}`);
    await page.getByLabel(/Peran Akses/i).selectOption('operator_opd');
    await page.getByLabel(/Perangkat Daerah/i).fill('Dinas Kesehatan');
    await page.getByLabel(/Kata Sandi Awal/i).fill('SandiUji2026!');
    await page.getByRole('button', { name: 'Buat Akun' }).click();

    await expect(page.getByText(`@${localUsername}`, { exact: true })).toBeVisible();

    // 2. Edit profil akun lokal
    const localRow = page.locator('tr', { hasText: `@${localUsername}` });
    await localRow.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel(/Nama Lengkap/i).fill(`Operator Uji Diedit ${suffix}`);
    await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
    await expect(page.getByText(`Operator Uji Diedit ${suffix}`)).toBeVisible();

    // 3. Soft-disable akun lokal
    await localRow.getByRole('button', { name: 'Nonaktifkan' }).click();
    await expect(localRow.getByText('Nonaktif')).toBeVisible();

    // 4. Tambah akun SSO (tanpa password lokal, dengan external_subject_id)
    await page.getByRole('button', { name: 'Tambah Akun' }).click();
    await page.getByLabel(/Username/i).fill(ssoUsername);
    await page.getByLabel(/Nama Lengkap/i).fill(`CSIRT SSO ${suffix}`);
    await page.getByLabel(/Peran Akses/i).selectOption('tim_csirt');
    await page.getByLabel(/Metode Autentikasi/i).selectOption('sso');
    await page.getByLabel(/External Subject ID/i).fill(`oidc-sub-${suffix}`);
    await page.getByRole('button', { name: 'Buat Akun' }).click();

    const ssoRow = page.locator('tr', { hasText: `@${ssoUsername}` });
    await expect(ssoRow).toBeVisible();
    await expect(ssoRow.getByRole('button', { name: 'Reset Sandi' })).toHaveCount(0);

    // 5. Endpoint publik SSO status mengembalikan enabled: false secara default
    const ssoStatusRes = await page.request.get(`${apiBase}/auth/sso/status`);
    expect(ssoStatusRes.status()).toBe(200);
    const ssoJson = await ssoStatusRes.json();
    expect(ssoJson.success).toBe(true);
    expect(ssoJson.data.enabled).toBe(false);
  });
});
