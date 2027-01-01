import { expect, test } from '@playwright/test';
import {
  API_BASE_URL,
  CREDENTIALS,
  CSIRT_STORAGE_STATE,
  findServiceByName,
  OPERATOR_STORAGE_STATE,
} from './helpers';

const CSRF_HEADERS = { 'X-PRIMA-CSRF': '1' } as const;

test.describe('RBAC Multi-Role — operator_opd', () => {
  test.use({ storageState: OPERATOR_STORAGE_STATE });

  test('dashboard, katalog, kemiripan, tiket, dan API notifikasi dibatasi sesuai role operator_opd', async ({
    page,
    request,
  }) => {
    const ownSvc = await findServiceByName(request, 'Portal Pengaduan Warga Sandbox');
    const ownDynamicSvc = await findServiceByName(request, 'Layanan Dinamis Sandbox');
    const otherOpdSvc = await findServiceByName(request, 'Informasi Pariwisata Sandbox');

    // 1. Dashboard: tombol run-all disembunyikan & API run-all ditolak 403
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Ringkasan Kesehatan Layanan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Jalankan Cek Semua' })).toHaveCount(0);

    const runAllRes = await request.post(`${API_BASE_URL}/health-checks/run-all`, {
      headers: CSRF_HEADERS,
    });
    expect(runAllRes.status()).toBe(403);

    // 2. Katalog Layanan: Import CSV disembunyikan; OPD sendiri bisa dicek; OPD lain dibatasi UI & 403 di API
    await page.goto('/services');
    await expect(page.getByRole('heading', { name: 'Katalog Layanan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import CSV' })).toHaveCount(0);

    // Cek manual layanan OPD milik sendiri -> berhasil
    await page.goto(`/services/${ownSvc.id}`);
    await expect(page.getByRole('heading', { name: ownSvc.name })).toBeVisible();
    const ownCheckPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/services/${ownSvc.id}/check`) &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Cek Sekarang' }).click();
    expect((await ownCheckPromise).ok()).toBeTruthy();

    // Layanan OPD lain: tidak ada tombol Cek Sekarang di UI & API check/update ditolak 403
    await page.goto(`/services/${otherOpdSvc.id}`);
    await expect(page.getByRole('heading', { name: otherOpdSvc.name })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cek Sekarang' })).toHaveCount(0);

    const otherCheckRes = await request.post(`${API_BASE_URL}/services/${otherOpdSvc.id}/check`, {
      headers: CSRF_HEADERS,
    });
    expect(otherCheckRes.status()).toBe(403);

    const otherUpdateRes = await request.put(`${API_BASE_URL}/services/${otherOpdSvc.id}`, {
      headers: CSRF_HEADERS,
      data: {
        name: otherOpdSvc.name,
        opd_name: otherOpdSvc.opd_name,
        category: 'layanan_publik',
        ownership: 'lokal_pemkab',
        access_scope: 'publik',
        lifecycle_status: 'aktif',
        catalog_source: 'inventaris_internal',
        monitoring_enabled: true,
      },
    });
    expect(otherUpdateRes.status()).toBe(403);

    // 3. Kemiripan: disembunyikan dari sidebar, redirect ke dashboard, & GET /similarity/pairs ditolak 403
    await expect(page.getByRole('link', { name: 'Kemiripan & Rasionalisasi' })).toHaveCount(0);
    await page.goto('/similarity');
    await expect(page).toHaveURL(/\/$/);
    const simPairsRes = await request.get(`${API_BASE_URL}/similarity/pairs`);
    expect(simPairsRes.status()).toBe(403);

    // 4. Tiket: hanya melihat OPD sendiri, tanpa opsi eskalasi CSIRT, dan tidak bisa mengubah status ke closed
    await page.goto('/tickets');
    await expect(page.getByRole('heading', { name: /Tiket & Eskalasi/ })).toBeVisible();
    await expect(page.getByText(`Cakupan OPD: ${CREDENTIALS.operator.opdName}`)).toBeVisible();

    const listTicketsRes = await request.get(`${API_BASE_URL}/tickets?per_page=50`);
    expect(listTicketsRes.ok()).toBeTruthy();
    const listTicketsBody = (await listTicketsRes.json()) as {
      data: Array<{ opd_name: string }>;
    };
    for (const item of listTicketsBody.data) {
      expect(item.opd_name).toBe(CREDENTIALS.operator.opdName);
    }

    // Modal buat tiket tidak menampilkan opsi eskalasi CSIRT
    await page.getByRole('button', { name: 'Buat Tiket Baru' }).click();
    const ticketDialog = page.getByRole('dialog');
    await expect(ticketDialog.getByText(/Eskalasi langsung ke BEKASIKAB-CSIRT/)).toHaveCount(0);
    await ticketDialog.getByRole('button', { name: 'Batal' }).click();

    // Buat tiket OPD sendiri -> transisi open -> in_progress -> resolved -> tidak bisa closed (UI & API 403)
    const opTicketRes = await request.post(`${API_BASE_URL}/tickets`, {
      headers: CSRF_HEADERS,
      data: {
        service_id: ownDynamicSvc.id,
        title: `[E2E Operator] Uji Batasan Tutup Tiket ${Date.now()}`,
        description: 'Tiket uji pembatasan role operator_opd.',
        category: 'other',
        priority: 'low',
      },
    });
    expect(opTicketRes.status()).toBe(201);
    const opTicket = (await opTicketRes.json()) as { data: { id: number } };

    await page.goto(`/tickets/${opTicket.data.id}`);
    await expect(page.getByRole('button', { name: 'Eskalasi ke BEKASIKAB-CSIRT' })).toHaveCount(0);

    // open -> in_progress -> resolved
    await page.getByRole('button', { name: 'Mulai Tindak Lanjut (In Progress)' }).click();
    await expect(page.getByRole('button', { name: 'Tandai Selesai (Resolved)' })).toBeVisible();
    await page
      .getByLabel(/Catatan Bukti Perbaikan/)
      .fill('Perbaikan selesai oleh operator OPD.');
    await page.getByRole('button', { name: 'Tandai Selesai (Resolved)' }).click();

    await expect(page.getByText(/Penutupan akhir/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tutup Tiket (Closed)' })).toHaveCount(0);

    const closeAttemptRes = await request.patch(
      `${API_BASE_URL}/tickets/${opTicket.data.id}/status`,
      {
        headers: CSRF_HEADERS,
        data: { status: 'closed', note: 'Operator mencoba menutup tiket' },
      },
    );
    expect(closeAttemptRes.status()).toBe(403);

    // 5. API Notifikasi Telegram & Manajemen Pengguna wajib mengembalikan 403 Forbidden
    const tgStatusRes = await request.get(`${API_BASE_URL}/notifications/telegram/status`);
    expect(tgStatusRes.status()).toBe(403);

    const tgTestRes = await request.post(`${API_BASE_URL}/notifications/telegram/test`, {
      headers: CSRF_HEADERS,
    });
    expect(tgTestRes.status()).toBe(403);

    await expect(page.getByRole('link', { name: 'Manajemen Pengguna' })).toHaveCount(0);
    const usersRes = await request.get(`${API_BASE_URL}/users`);
    expect(usersRes.status()).toBe(403);
  });
});

test.describe('RBAC Multi-Role — tim_csirt', () => {
  test.use({ storageState: CSIRT_STORAGE_STATE });

  test('dashboard, katalog lintas OPD, kemiripan, tiket keamanan, dan API notifikasi sesuai role tim_csirt', async ({
    page,
    request,
  }) => {
    const retribusiSvc = await findServiceByName(request, 'Portal Retribusi Daerah Sandbox');
    const kesehatanSvc = await findServiceByName(request, 'Portal Kesehatan Masyarakat Sandbox');

    // 1. Dashboard: tombol monitoring massal tersedia (canRunAll)
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Ringkasan Kesehatan Layanan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Jalankan Cek Semua' })).toBeVisible();

    // 2. Katalog Layanan: tidak boleh tambah/import/edit/arsip, tetapi bisa cek layanan lintas OPD
    await page.goto('/services');
    await expect(page.getByRole('heading', { name: 'Katalog Layanan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tambah Layanan' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Import CSV' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Arsipkan / })).toHaveCount(0);

    await page.goto(`/services/${retribusiSvc.id}`);
    await expect(page.getByRole('heading', { name: retribusiSvc.name })).toBeVisible();
    const csirtCheckPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/services/${retribusiSvc.id}/check`) &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Cek Sekarang' }).click();
    expect((await csirtCheckPromise).ok()).toBeTruthy();

    // 3. Audit Kebersihan Data & Kemiripan: tidak ada tombol mutasi layanan/tiket non-keamanan untuk tim_csirt
    await page.goto('/hygiene');
    await expect(page.getByRole('heading', { name: /Audit Kebersihan Data/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buat Tiket' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Perbaiki' })).toHaveCount(0);

    await page.goto('/similarity');
    await expect(
      page.getByRole('heading', { name: /Kemiripan & Rasionalisasi Layanan/ }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ekspor CSV' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Jalankan Analisis Kemiripan' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Buat Tiket' })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /Tinjau Keputusan|Ubah Keputusan/ }),
    ).toHaveCount(0);

    // 4. Tiket: ditolak 403 saat membuat tiket non-keamanan (data_hygiene) tanpa eskalasi CSIRT
    const nonSecurityRes = await request.post(`${API_BASE_URL}/tickets`, {
      headers: CSRF_HEADERS,
      data: {
        service_id: kesehatanSvc.id,
        title: '[E2E CSIRT] Coba buat tiket data hygiene',
        category: 'data_hygiene',
        priority: 'medium',
      },
    });
    expect(nonSecurityRes.status()).toBe(403);

    // Dapat membuat tiket keamanan (content_anomaly) dan menindaklanjuti hingga resolved & closed
    await page.goto('/tickets');
    await page.getByRole('button', { name: 'Buat Tiket Baru' }).click();
    const dialog = page.getByRole('dialog');
    // Verifikasi sinkronisasi kategori otomatis saat tim_csirt melepas centang eskalasi CSIRT
    const escalateToggle = dialog.getByLabel(/Eskalasi langsung ke BEKASIKAB-CSIRT/);
    await escalateToggle.check();
    await dialog.getByLabel(/Kategori Masalah/).selectOption('data_hygiene');
    await escalateToggle.uncheck();
    await expect(dialog.getByLabel(/Kategori Masalah/)).toHaveValue('content_anomaly');

    await dialog.getByLabel('Saring daftar layanan atau OPD').fill(kesehatanSvc.name);
    await dialog.getByLabel(/Layanan Terdampak/).selectOption(String(kesehatanSvc.id));
    await dialog.getByLabel(/Kategori Masalah/).selectOption('content_anomaly');
    const csirtTicketTitle = `[E2E CSIRT] Insiden Defacement ${Date.now()}`;
    await dialog.getByLabel(/Judul Tiket/).fill(csirtTicketTitle);
    await dialog
      .getByLabel(/Deskripsi Temuan/)
      .fill('Penanganan forensik insiden defacement oleh tim_csirt.');

    const createSecTicketPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/tickets') && res.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Buat Tiket', exact: true }).click();
    const createSecRes = await createSecTicketPromise;
    expect(createSecRes.status()).toBe(201);
    const secTicket = (await createSecRes.json()) as { data: { id: number } };

    await page.goto(`/tickets/${secTicket.data.id}`);
    await expect(page.getByRole('heading', { name: csirtTicketTitle })).toBeVisible();

    await page.getByRole('button', { name: 'Mulai Tindak Lanjut (In Progress)' }).click();
    await expect(page.getByRole('button', { name: 'Tandai Selesai (Resolved)' })).toBeVisible();

    await page
      .getByLabel(/Catatan Bukti Perbaikan/)
      .fill('Halaman defacement dibersihkan dan celah ditutup.');
    await page.getByRole('button', { name: 'Tandai Selesai (Resolved)' }).click();
    await expect(page.getByRole('button', { name: 'Tutup Tiket (Closed)' })).toBeVisible();

    await page.getByRole('button', { name: 'Tutup Tiket (Closed)' }).click();
    await expect(page.getByText(/Tiket ini telah berstatus/)).toBeVisible();

    // 5. API Notifikasi Telegram & Manajemen Pengguna wajib mengembalikan 403 Forbidden
    const tgTestRes = await request.post(`${API_BASE_URL}/notifications/telegram/test`, {
      headers: CSRF_HEADERS,
    });
    expect(tgTestRes.status()).toBe(403);

    await expect(page.getByRole('link', { name: 'Manajemen Pengguna' })).toHaveCount(0);
    const usersRes = await request.get(`${API_BASE_URL}/users`);
    expect(usersRes.status()).toBe(403);
  });
});
