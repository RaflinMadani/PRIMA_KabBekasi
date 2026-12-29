import type { APIRequestContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export const AUTH_DIR = path.join(currentDir, '.auth');
export const ADMIN_STORAGE_STATE = path.join(AUTH_DIR, 'admin.json');
export const CSIRT_STORAGE_STATE = path.join(AUTH_DIR, 'csirt.json');
export const OPERATOR_STORAGE_STATE = path.join(AUTH_DIR, 'operator.json');

export const API_BASE_URL = (process.env.E2E_API_BASE_URL || 'http://localhost:8080/api/v1').replace(/\/+$/, '');
export const TELEGRAM_MOCK_URL = (process.env.E2E_TELEGRAM_MOCK_URL || '').replace(/\/+$/, '');

export const CREDENTIALS = {
  admin: {
    username: process.env.E2E_ADMIN_USERNAME || 'admin',
    password: process.env.E2E_ADMIN_PASSWORD || 'AdminPRIMA2026!',
  },
  csirt: {
    username: process.env.E2E_CSIRT_USERNAME || 'csirt_e2e',
    password: process.env.E2E_CSIRT_PASSWORD || 'CsirtPRIMA2026!',
  },
  operator: {
    username: process.env.E2E_OPERATOR_USERNAME || 'operator_e2e',
    password: process.env.E2E_OPERATOR_PASSWORD || 'OperatorPRIMA2026!',
    opdName: 'Dinas Komunikasi, Informatika, Persandian dan Statistik',
  },
} as const;

export interface ServiceRecordDTO {
  id: number;
  name: string;
  opd_name: string;
  url: string | null;
  last_health_status: string | null;
}

export interface TelegramMockMessage {
  path: string;
  payload: {
    chat_id?: string;
    message_thread_id?: number;
    text?: string;
    parse_mode?: string;
    disable_web_page_preview?: boolean;
  };
  receivedAt: string;
}

export async function loginViaUI(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);

  const loginResponse = page.waitForResponse(
    (res) => res.url().includes('/auth/login') && res.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Masuk ke Konsol' }).click();
  const res = await loginResponse;
  expect(res.ok(), `Login gagal untuk ${username} (HTTP ${res.status()})`).toBeTruthy();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Ringkasan Kesehatan Layanan' })).toBeVisible();
}

export async function findServiceByName(
  request: APIRequestContext,
  exactName: string,
): Promise<ServiceRecordDTO> {
  const res = await request.get(
    `${API_BASE_URL}/services?search=${encodeURIComponent(exactName)}&per_page=50`,
  );
  expect(res.ok(), `Gagal mencari layanan "${exactName}" (HTTP ${res.status()})`).toBeTruthy();
  const body = (await res.json()) as { data: ServiceRecordDTO[] };
  const found = body.data.find((item) => item.name === exactName);
  expect(found, `Layanan sandbox "${exactName}" tidak ditemukan di database`).toBeDefined();
  return found!;
}

export async function clearTelegramMockMessages(request: APIRequestContext): Promise<void> {
  if (!TELEGRAM_MOCK_URL) return;
  const res = await request.delete(`${TELEGRAM_MOCK_URL}/__messages`);
  expect(res.ok()).toBeTruthy();
}

export async function fetchTelegramMockMessages(
  request: APIRequestContext,
): Promise<TelegramMockMessage[]> {
  if (!TELEGRAM_MOCK_URL) return [];
  const res = await request.get(`${TELEGRAM_MOCK_URL}/__messages`);
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { messages: TelegramMockMessage[] };
  return body.messages;
}
