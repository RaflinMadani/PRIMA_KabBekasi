import { expect, test } from '@playwright/test';

test.describe('Manajemen Pengguna (Admin Kominfo)', () => {
  test('admin dapat membuat, mengedit, mereset sandi, dan menonaktifkan akun lokal', async ({ page }) => {
    const suffix = Date.now().toString().slice(-6);
    const localUsername = `e2e_opd_${suffix}`;

    await page.goto('/users');
    await expect(page.getByRole('heading', { name: 'Manajemen Pengguna' })).toBeVisible();

    // 1. Tambah akun lokal Operator OPD
    await page.getByRole('button', { name: 'Tambah Akun' }).click();
    await page.getByLabel(/Username/i).fill(localUsername);
    await page.getByLabel(/Nama Lengkap/i).fill(`Operator Uji ${suffix}`);
    await page.getByLabel(/Peran Akses/i).selectOption('operator_opd');
    await page.getByLabel(/Perangkat Daerah/i).fill('Dinas Kesehatan');
    await page.getByLabel(/Kata Sandi Awal/i).fill('SandiUji2026!');
    await page.getByRole('button', { name: 'Buat Akun' }).click();

    await expect(page.getByText(`@${localUsername}`)).toBeVisible();

    // 2. Edit profil akun lokal
    const localRow = page.locator('tr', { hasText: `@${localUsername}` });
    await localRow.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel(/Nama Lengkap/i).fill(`Operator Uji Diedit ${suffix}`);
    await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
    await expect(page.getByText(`Operator Uji Diedit ${suffix}`)).toBeVisible();

    // 3. Tombol Reset Sandi tersedia untuk akun lokal
    await expect(localRow.getByRole('button', { name: 'Reset Sandi' })).toBeVisible();

    // 4. Soft-disable akun lokal
    await localRow.getByRole('button', { name: 'Nonaktifkan' }).click();
    await expect(localRow.getByText('Nonaktif')).toBeVisible();
  });
});
