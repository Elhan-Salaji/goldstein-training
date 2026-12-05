import { defineConfig, devices } from '@playwright/test';

/**
 * Screenshots für App Store und Google Play (#111), kein Teil der normalen
 * E2E-Tests. Lauf: WGER=1 tools/e2e/scripts/ci.sh --config playwright.store.config.ts
 * Bilder unter reports/store/.
 */
export default defineConfig({
  testDir: 'store',
  workers: 1,
  timeout: 180_000,
  reporter: 'list',
  outputDir: '../../reports/store-results',
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8081/app/',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    colorScheme: 'dark',
  },
  projects: [
    // App Store: iPhone 6,9 Zoll, 1320 × 2868
    {
      name: 'iphone-6-9',
      use: {
        ...devices['iPhone 15 Pro Max'],
        browserName: 'chromium',
        viewport: { width: 440, height: 956 },
        deviceScaleFactor: 3,
      },
    },
    // Google Play: Handy 1080 × 1920
    {
      name: 'android',
      use: {
        ...devices['Pixel 7'],
        browserName: 'chromium',
        viewport: { width: 360, height: 640 },
        deviceScaleFactor: 3,
      },
    },
  ],
});
