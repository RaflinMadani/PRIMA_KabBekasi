import { expect, test as setup } from '@playwright/test';
import fs from 'node:fs';
import {
  ADMIN_STORAGE_STATE,
  AUTH_DIR,
  CREDENTIALS,
  CSIRT_STORAGE_STATE,
  loginViaUI,
  OPERATOR_STORAGE_STATE,
} from './helpers';

setup.beforeAll(() => {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
});

setup('authenticate as admin_kominfo', async ({ page }) => {
  await loginViaUI(page, CREDENTIALS.admin.username, CREDENTIALS.admin.password);
  await expect(page.getByRole('button', { name: 'Jalankan Cek Semua' })).toBeVisible();
  await page.context().storageState({ path: ADMIN_STORAGE_STATE });
});

setup('authenticate as tim_csirt', async ({ page }) => {
  await loginViaUI(page, CREDENTIALS.csirt.username, CREDENTIALS.csirt.password);
  await expect(page.getByRole('button', { name: 'Jalankan Cek Semua' })).toBeVisible();
  await page.context().storageState({ path: CSIRT_STORAGE_STATE });
});

setup('authenticate as operator_opd', async ({ page }) => {
  await loginViaUI(page, CREDENTIALS.operator.username, CREDENTIALS.operator.password);
  await expect(page.getByRole('button', { name: 'Jalankan Cek Semua' })).toHaveCount(0);
  await page.context().storageState({ path: OPERATOR_STORAGE_STATE });
});
