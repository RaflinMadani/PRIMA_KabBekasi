import { expect, test } from '@playwright/test';
import { API_BASE_URL, findServiceByName } from './helpers';

test.describe('Pilar 2 Data Hygiene & Pilar 3 Kemiripan Layanan', () => {
  test('halaman /hygiene memuat skor kebersihan data dan tabel temuan sandbox', async ({
    page,
    request,
  }) => {
    // Pastikan layanan sandbox salah-judul sudah dicek agar isu metadata_mismatch terdeteksi secara deterministik.
    const wrongTitleSvc = await findServiceByName(request, 'Layanan Perpustakaan Digital Sandbox');
    const checkRes = await request.post(`${API_BASE_URL}/services/${wrongTitleSvc.id}/check`, {
      headers: { 'X-PRIMA-CSRF': '1' },
    });
    expect(checkRes.ok()).toBeTruthy();

    await page.goto('/hygiene');
    await expect(page.getByRole('heading', { name: 'Audit Kebersihan Data' })).toBeVisible();
    await expect(page.getByText('Skor Kebersihan Data')).toBeVisible();
    await expect(
      page.getByRole('progressbar', { name: 'Skor kebersihan data katalog' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Daftar Temuan' })).toBeVisible();

    // Cari layanan sandbox salah-judul pada daftar isu hygiene
    const searchIssuesPromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'GET' &&
        res.url().includes('/api/v1/hygiene/issues') &&
        new URL(res.url()).searchParams.get('search') === wrongTitleSvc.name,
    );
    await page.getByLabel('Cari temuan kebersihan data').fill(wrongTitleSvc.name);
    await searchIssuesPromise;

    await expect(page.locator('tbody tr', { hasText: wrongTitleSvc.name }).first()).toBeVisible();
  });

  test('halaman /similarity menjalankan analisis kemiripan, menampilkan pasangan sandbox, dan membuka modal tinjauan', async ({
    page,
  }) => {
    await page.goto('/similarity');
    await expect(
      page.getByRole('heading', { name: /Kemiripan & Rasionalisasi Layanan/ }),
    ).toBeVisible();

    const runPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/similarity/run') && res.request().method() === 'POST',
    );
    const runBtn = page.getByRole('button', { name: 'Jalankan Analisis Kemiripan' });
    await runBtn.click();
    const runRes = await runPromise;
    expect(runRes.status()).toBe(202);

    // Tunggu proses analisis asinkron selesai hingga tombol kembali aktif
    await expect(runBtn).toBeEnabled({ timeout: 30_000 });

    // Cari pasangan sandbox duplikat/mirip ("Bantuan Sosial Sandbox" atau "Elektronik Tata Naskah Sandbox")
    const searchPairsPromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'GET' &&
        res.url().includes('/api/v1/similarity/pairs') &&
        new URL(res.url()).searchParams.get('search') === 'Bantuan Sosial Sandbox',
    );
    await page.getByLabel('Cari pasangan layanan').fill('Bantuan Sosial Sandbox');
    await searchPairsPromise;

    const pairCard = page.locator('article', { hasText: 'Bantuan Sosial Sandbox' }).first();
    await expect(pairCard).toBeVisible();

    // Uji buka modal review pasangan kemiripan
    await pairCard.getByRole('button', { name: /Tinjau Keputusan|Ubah Keputusan/ }).click();
    const reviewDialog = page.getByRole('dialog');
    await expect(
      reviewDialog.getByRole('heading', { name: 'Keputusan Tinjauan Kemiripan Layanan' }),
    ).toBeVisible();
    await expect(reviewDialog.getByLabel(/Catatan Tinjauan/)).toBeVisible();

    await reviewDialog.getByRole('button', { name: 'Batal' }).click();
    await expect(reviewDialog).toBeHidden();
  });
});
