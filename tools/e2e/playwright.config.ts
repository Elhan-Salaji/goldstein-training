import { defineConfig, devices } from '@playwright/test';

/** API, Mailpit und der App-Export müssen laufen (siehe README, Abschnitt E2E). */
export default defineConfig({
  testDir: 'tests',
  // Ein Worker: Better Auth begrenzt Anmeldungen pro IP.
  workers: 1,
  retries: process.env['CI'] === undefined ? 0 : 1,
  timeout: 60_000,
  reporter: [['list'], ['html', { outputFolder: '../../reports/e2e', open: 'never' }]],
  outputDir: '../../reports/e2e-results',
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8081/app/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  },
  projects: [{ name: 'mobil', use: { ...devices['Pixel 7'], browserName: 'chromium' } }],
});
