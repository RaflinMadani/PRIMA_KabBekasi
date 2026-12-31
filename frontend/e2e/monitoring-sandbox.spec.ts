import { expect, test } from '@playwright/test';
import {
  API_BASE_URL,
  clearTelegramMockMessages,
  fetchTelegramMockMessages,
  findServiceByName,
  TELEGRAM_MOCK_URL,
} from './helpers';

test.describe('Pilar 1 Monitoring Sandbox & Webhook Telegram', () => {
  test('cek manual normal, down-500, dan anomali-judol memperbarui badge, riwayat, dashboard, dan notifikasi Telegram', async ({
    page,
    request,
  }) => {
    const normalSvc = await findServiceByName(request, 'Portal Pengaduan Warga Sandbox');
    const downSvc = await findServiceByName(request, 'Portal Retribusi Daerah Sandbox');
    const anomalySvc = await findServiceByName(request, 'Informasi Pariwisata Sandbox');

    if (TELEGRAM_MOCK_URL) {
      await clearTelegramMockMessages(request);
    }

    // 1. Layanan normal -> status UP
    await page.goto(`/services/${normalSvc.id}`);
    await expect(page.getByRole('heading', { name: normalSvc.name })).toBeVisible();
    const normalCheckRes = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/services/${normalSvc.id}/check`) &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Cek Sekarang' }).click();
    const normalRes = await normalCheckRes;
    expect(normalRes.ok()).toBeTruthy();

    await expect(page.getByText('UP', { exact: true }).first()).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();

    // 2. Layanan down-500 -> status DOWN
    await page.goto(`/services/${downSvc.id}`);
    await expect(page.getByRole('heading', { name: downSvc.name })).toBeVisible();
    const downCheckRes = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/services/${downSvc.id}/check`) &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Cek Sekarang' }).click();
    const downRes = await downCheckRes;
    expect(downRes.ok()).toBeTruthy();

    await expect(page.getByText('DOWN', { exact: true }).first()).toBeVisible();
    await expect(page.locator('tbody tr').first()).toContainText('500');

    // 3. Layanan anomali-judol -> status Anomali + alert anomali
    await page.goto(`/services/${anomalySvc.id}`);
    await expect(page.getByRole('heading', { name: anomalySvc.name })).toBeVisible();
    const anomalyCheckRes = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/services/${anomalySvc.id}/check`) &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Cek Sekarang' }).click();
    const anomalyRes = await anomalyCheckRes;
    expect(anomalyRes.ok()).toBeTruthy();

    await expect(page.getByText('Anomali', { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Terdeteksi Indikasi Anomali Konten' }),
    ).toBeVisible();

    // 4. Dashboard menampilkan layanan bermasalah di daftar isu prioritas
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Ringkasan Kesehatan Layanan' })).toBeVisible();
    await expect(page.getByText(downSvc.name).first()).toBeVisible();
    await expect(page.getByText(anomalySvc.name).first()).toBeVisible();

    // 5. Bila mock server Telegram aktif, verifikasi payload webhook & endpoint admin Telegram
    if (TELEGRAM_MOCK_URL) {
      await expect
        .poll(
          async () => {
            const msgs = await fetchTelegramMockMessages(request);
            const texts = msgs.map((m) => m.payload.text ?? '');
            const hasDown = texts.some(
              (t) => t.includes(downSvc.name) && t.includes('Layanan DOWN'),
            );
            const hasAnomaly = texts.some(
              (t) => t.includes(anomalySvc.name) && t.includes('ANOMALI KONTEN'),
            );
            return hasDown && hasAnomaly;
          },
          { timeout: 10_000, message: 'Mock Telegram belum menerima alert down & anomali' },
        )
        .toBeTruthy();

      const statusRes = await request.get(`${API_BASE_URL}/notifications/telegram/status`);
      expect(statusRes.status()).toBe(200);
      const statusText = await statusRes.text();
      expect(statusText).not.toContain('bot_token');
      const statusJson = JSON.parse(statusText) as {
        data: { enabled: boolean; configured: boolean; chat_id_masked: string };
      };
      expect(statusJson.data.enabled).toBe(true);
      expect(statusJson.data.configured).toBe(true);
      expect(statusJson.data.chat_id_masked).toContain('****');

      const testSendRes = await request.post(`${API_BASE_URL}/notifications/telegram/test`, {
        headers: { 'X-PRIMA-CSRF': '1' },
      });
      expect(testSendRes.status()).toBe(200);
    }
  });
});
