import { expect, test } from '@playwright/test';
import {
  API_BASE_URL,
  clearTelegramMockMessages,
  fetchTelegramMockMessages,
  TELEGRAM_MOCK_URL,
} from './helpers';

test.describe('Pilar 4 Manajemen Tiket, Anti-Duplikasi 409, Eskalasi CSIRT & Audit Trail', () => {
  test('siklus lengkap tiket: create, 409 conflict, open -> in_progress -> escalate CSIRT -> comment -> resolved -> closed', async ({
    page,
    request,
  }) => {
    const suffix = Date.now();
    const svcName = `[E2E] Layanan Tiket ${suffix}`;
    const ticketTitle = `[E2E] Gangguan Kritis ${suffix}`;
    const escalationReason = `Indikasi penyusupan anomali konten E2E ${suffix}`;
    const commentText = `Koordinasi mitigasi WAF dengan PIC OPD ${suffix}`;
    const resolutionText = `Pemulihan selesai, layanan kembali HTTP 200 normal ${suffix}`;

    // Buat layanan [E2E] khusus agar tes 100% deterministik dan bebas konflik antar eksekusi.
    const createSvcRes = await request.post(`${API_BASE_URL}/services`, {
      headers: { 'X-PRIMA-CSRF': '1' },
      data: {
        name: svcName,
        acronym: `TKT${String(suffix).slice(-4)}`,
        url: 'http://127.0.0.1:9090/sites/anomali-judol',
        description: 'Layanan uji khusus alur tiket dan eskalasi CSIRT pada pengujian E2E.',
        opd_name: 'Dinas Pariwisata',
        category: 'layanan_publik',
        ownership: 'lokal_pemkab',
        access_scope: 'publik',
        lifecycle_status: 'perlu_evaluasi',
        pic_name: 'PIC Uji Tiket',
        pic_contact: '0812-1111-2222',
        release_year: 2026,
        catalog_source: 'inventaris_internal',
        monitoring_enabled: true,
      },
    });
    expect(createSvcRes.status()).toBe(201);
    const createdSvc = (await createSvcRes.json()) as { data: { id: number } };
    const serviceId = createdSvc.data.id;

    try {
      await page.goto('/tickets');
      await expect(page.getByRole('heading', { name: /Tiket & Eskalasi/ })).toBeVisible();

      // 1. Buat tiket baru (kategori downtime, prioritas high)
      await page.getByRole('button', { name: 'Buat Tiket Baru' }).click();
      const createDialog = page.getByRole('dialog');
      await expect(createDialog.getByRole('heading', { name: 'Buat Tiket Baru' })).toBeVisible();

      await createDialog.getByLabel('Saring daftar layanan atau OPD').fill(svcName);
      await createDialog.getByLabel(/Layanan Terdampak/).selectOption(String(serviceId));
      await createDialog.getByLabel(/Kategori Masalah/).selectOption('downtime');
      await createDialog.getByLabel(/Prioritas/).selectOption('high');
      await createDialog.getByLabel(/Judul Tiket/).fill(ticketTitle);
      await createDialog
        .getByLabel(/Deskripsi Temuan/)
        .fill('Layanan mengalami gangguan dan dicurigai anomali.');

      const createTicketPromise = page.waitForResponse(
        (res) => res.url().endsWith('/api/v1/tickets') && res.request().method() === 'POST',
      );
      await createDialog.getByRole('button', { name: 'Buat Tiket', exact: true }).click();
      const createTicketRes = await createTicketPromise;
      expect(createTicketRes.status()).toBe(201);
      const createdTicket = (await createTicketRes.json()) as {
        data: { id: number; ticket_code: string };
      };
      const ticketId = createdTicket.data.id;
      await expect(createDialog).toBeHidden();

      // 2. Uji anti-duplikasi HTTP 409 Conflict -> muncul banner & tombol "Buka Tiket yang Ada"
      await page.getByRole('button', { name: 'Buat Tiket Baru' }).click();
      const dupDialog = page.getByRole('dialog');
      await dupDialog.getByLabel('Saring daftar layanan atau OPD').fill(svcName);
      await dupDialog.getByLabel(/Layanan Terdampak/).selectOption(String(serviceId));
      await dupDialog.getByLabel(/Kategori Masalah/).selectOption('downtime');
      await dupDialog.getByLabel(/Judul Tiket/).fill(`${ticketTitle} (Duplikat)`);

      const dupResPromise = page.waitForResponse(
        (res) => res.url().endsWith('/api/v1/tickets') && res.request().method() === 'POST',
      );
      await dupDialog.getByRole('button', { name: 'Buat Tiket', exact: true }).click();
      const dupRes = await dupResPromise;
      expect(dupRes.status()).toBe(409);

      await expect(dupDialog.getByRole('alert')).toContainText('Tiket Aktif Sudah Ada');
      const openExistingBtn = dupDialog.getByRole('button', { name: 'Buka Tiket yang Ada' });
      await expect(openExistingBtn).toBeVisible();
      await openExistingBtn.click();

      // 3. Masuk ke /tickets/:id dan jalankan state machine lengkap
      await expect(page).toHaveURL(new RegExp(`/tickets/${ticketId}$`));
      await expect(page.getByRole('heading', { name: ticketTitle })).toBeVisible();

      // 3a. open -> in_progress
      await page
        .getByLabel(/Catatan Transisi Status/)
        .fill('Tim teknis mulai melakukan penelusuran insiden.');
      const inProgPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/tickets/${ticketId}/status`) &&
          res.request().method() === 'PATCH',
      );
      await page.getByRole('button', { name: 'Mulai Tindak Lanjut (In Progress)' }).click();
      expect((await inProgPromise).ok()).toBeTruthy();
      await expect(page.getByRole('button', { name: 'Tandai Selesai (Resolved)' })).toBeVisible();

      // 3b. Eskalasi ke BEKASIKAB-CSIRT (catatan wajib)
      if (TELEGRAM_MOCK_URL) {
        await clearTelegramMockMessages(request);
      }
      await page.getByRole('button', { name: 'Eskalasi ke BEKASIKAB-CSIRT' }).click();
      await page.getByLabel(/Catatan Alasan Eskalasi/).fill(escalationReason);
      const escalatePromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/tickets/${ticketId}/status`) &&
          res.request().method() === 'PATCH',
      );
      await page.getByRole('button', { name: 'Konfirmasi Eskalasi CSIRT' }).click();
      expect((await escalatePromise).ok()).toBeTruthy();

      await expect(page.getByRole('button', { name: 'Eskalasi ke BEKASIKAB-CSIRT' })).toHaveCount(
        0,
      );

      if (TELEGRAM_MOCK_URL) {
        await expect
          .poll(
            async () => {
              const msgs = await fetchTelegramMockMessages(request);
              return msgs.some(
                (m) =>
                  (m.payload.text ?? '').includes('BEKASIKAB-CSIRT') &&
                  (m.payload.text ?? '').includes(escalationReason),
              );
            },
            { timeout: 10_000, message: 'Mock Telegram belum menerima notifikasi eskalasi CSIRT' },
          )
          .toBeTruthy();
      }

      // 3c. Tambah komentar tindak lanjut
      await page.getByLabel('Isi Catatan').fill(commentText);
      const commentPromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/tickets/${ticketId}/comments`) &&
          res.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Kirim Catatan' }).click();
      expect((await commentPromise).status()).toBe(201);

      // 3d. in_progress -> resolved (catatan wajib)
      await page.getByLabel(/Catatan Bukti Perbaikan/).fill(resolutionText);
      const resolvePromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/tickets/${ticketId}/status`) &&
          res.request().method() === 'PATCH',
      );
      await page.getByRole('button', { name: 'Tandai Selesai (Resolved)' }).click();
      expect((await resolvePromise).ok()).toBeTruthy();
      await expect(page.getByRole('button', { name: 'Tutup Tiket (Closed)' })).toBeVisible();

      // 3e. resolved -> closed
      await page
        .getByLabel(/Catatan Transisi Status/)
        .fill('Diverifikasi normal oleh Diskominfosantik, tiket ditutup.');
      const closePromise = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/v1/tickets/${ticketId}/status`) &&
          res.request().method() === 'PATCH',
      );
      await page.getByRole('button', { name: 'Tutup Tiket (Closed)' }).click();
      expect((await closePromise).ok()).toBeTruthy();

      // 4. Verifikasi audit trail kronologis & kontrol status terkunci setelah closed
      await expect(page.getByText(/Tiket ini telah berstatus/)).toBeVisible();
      await expect(page.getByText(/arsip baca-saja/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Tutup Tiket (Closed)' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Kirim Catatan' })).toHaveCount(0);

      const timeline = page.locator('ol');
      await expect(timeline).toContainText(escalationReason);
      await expect(timeline).toContainText(commentText);
      await expect(timeline).toContainText(resolutionText);
      await expect(timeline).toContainText('Diverifikasi normal oleh Diskominfosantik');
    } finally {
      await request
        .delete(`${API_BASE_URL}/services/${serviceId}`, {
          headers: { 'X-PRIMA-CSRF': '1' },
        })
        .catch(() => {});
    }
  });
});
