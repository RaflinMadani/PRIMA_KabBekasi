import { expect, test } from '@playwright/test';
import { API_BASE_URL } from './helpers';

test.describe('Katalog Layanan CRUD', () => {
  test('buat layanan [E2E], cari, buka detail, edit persisten, lalu arsipkan untuk cleanup', async ({
    page,
    request,
  }) => {
    const suffix = Date.now();
    const serviceName = `[E2E] Layanan Uji ${suffix}`;
    const acronym = `E2E${String(suffix).slice(-4)}`;
    const serviceUrl = 'http://127.0.0.1:9090/sites/normal';
    const opdName = 'Dinas Komunikasi, Informatika, Persandian dan Statistik';
    const initialDesc = `Deskripsi awal layanan pengujian otomatis ${suffix}.`;
    const updatedDesc = `Deskripsi pembaruan layanan pengujian otomatis ${suffix}.`;
    const updatedPic = 'Budi Penguji E2E';

    let createdServiceId: number | null = null;
    let archivedByUI = false;

    try {
      await page.goto('/services');
      await expect(page.getByRole('heading', { name: 'Katalog Layanan' })).toBeVisible();

      // 1. Tambah layanan baru
      await page.getByRole('button', { name: 'Tambah Layanan' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { name: 'Tambah Layanan Baru' })).toBeVisible();

      await dialog.getByLabel(/Nama Layanan/).fill(serviceName);
      await dialog.getByLabel('Akronim').fill(acronym);
      await dialog.getByLabel(/Perangkat Daerah/).fill(opdName);
      await dialog.getByLabel('URL Layanan').fill(serviceUrl);
      await dialog.getByLabel('Deskripsi Fungsi').fill(initialDesc);
      await dialog.getByLabel('Nama PIC').fill('PIC Awal E2E');
      await dialog.getByLabel('Kontak PIC').fill('0812-0000-1111');

      const createResPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith('/api/v1/services') && res.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Simpan Layanan' }).click();
      const createRes = await createResPromise;
      expect(createRes.status()).toBe(201);
      const createBody = (await createRes.json()) as { data: { id: number } };
      createdServiceId = createBody.data.id;

      await expect(dialog).toBeHidden();

      // 2. Cari layanan via filter pencarian dan buka detail /services/:id
      const searchBox = page.getByLabel('Cari layanan');
      const searchResPromise = page.waitForResponse(
        (res) =>
          res.request().method() === 'GET' &&
          res.url().includes('/api/v1/services') &&
          new URL(res.url()).searchParams.get('search') === serviceName,
      );
      await searchBox.fill(serviceName);
      await searchResPromise;

      const row = page.locator('tbody tr', { hasText: serviceName });
      await expect(row).toBeVisible();
      await row.getByRole('link', { name: serviceName, exact: true }).click();

      await expect(page).toHaveURL(new RegExp(`/services/${createdServiceId}$`));
      await expect(page.getByRole('heading', { name: serviceName })).toBeVisible();
      await expect(page.getByText(serviceUrl)).toBeVisible();
      await expect(page.getByText(initialDesc)).toBeVisible();

      // 3. Kembali ke katalog, edit metadata layanan, pastikan persisten setelah reload
      await page.goto('/services');
      const searchAgainPromise = page.waitForResponse(
        (res) =>
          res.request().method() === 'GET' &&
          res.url().includes('/api/v1/services') &&
          new URL(res.url()).searchParams.get('search') === serviceName,
      );
      await page.getByLabel('Cari layanan').fill(serviceName);
      await searchAgainPromise;

      await page.getByRole('button', { name: `Edit ${serviceName}` }).click();
      const editDialog = page.getByRole('dialog');
      await expect(editDialog.getByRole('heading', { name: 'Edit Layanan' })).toBeVisible();

      await editDialog.getByLabel('Deskripsi Fungsi').fill(updatedDesc);
      await editDialog.getByLabel('Nama PIC').fill(updatedPic);

      const updateResPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/services/${createdServiceId}`) &&
          res.request().method() === 'PUT',
      );
      await editDialog.getByRole('button', { name: 'Simpan Perubahan' }).click();
      const updateRes = await updateResPromise;
      expect(updateRes.ok()).toBeTruthy();
      await expect(editDialog).toBeHidden();

      // Verifikasi persistensi setelah reload di halaman detail
      await page.goto(`/services/${createdServiceId}`);
      await page.reload();
      await expect(page.getByText(updatedDesc)).toBeVisible();
      await expect(page.getByText(updatedPic)).toBeVisible();

      // 4. Cleanup: arsipkan layanan via UI
      await page.goto('/services');
      const searchCleanupPromise = page.waitForResponse(
        (res) =>
          res.request().method() === 'GET' &&
          res.url().includes('/api/v1/services') &&
          new URL(res.url()).searchParams.get('search') === serviceName,
      );
      await page.getByLabel('Cari layanan').fill(serviceName);
      await searchCleanupPromise;

      page.once('dialog', (dlg) => dlg.accept());
      const archiveResPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/services/${createdServiceId}`) &&
          res.request().method() === 'DELETE',
      );
      await page.getByRole('button', { name: `Arsipkan ${serviceName}` }).click();
      const archiveRes = await archiveResPromise;
      expect(archiveRes.ok()).toBeTruthy();
      archivedByUI = true;

      await expect(page.locator('tbody tr', { hasText: serviceName })).toHaveCount(0);
    } finally {
      if (createdServiceId && !archivedByUI) {
        await request
          .delete(`${API_BASE_URL}/services/${createdServiceId}`, {
            headers: { 'X-PRIMA-CSRF': '1' },
          })
          .catch(() => {});
      }
    }
  });
});
