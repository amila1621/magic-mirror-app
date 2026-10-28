// Widget E2E (plan section 8 "Phase 2": Widget E2E). Runs the iframe app in
// mock mode (VITE_MOCK_API=1, no backend) on its own port, so a dev server on
// 5173 does not interfere. The host page is loaded from 127.0.0.1 and the
// frame from localhost: two different origins, as in production.
//
// Browser: Playwright's bundled Chromium when it is installed
// (`npx playwright install chromium`), otherwise the system Google Chrome
// (channel "chrome"), always headless.
import { existsSync } from 'node:fs';
import { chromium, defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 5179);

function bundledChromium() {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

const browser = process.env.E2E_CHANNEL
  ? { channel: process.env.E2E_CHANNEL }
  : bundledChromium()
    ? {}
    : { channel: 'chrome' };

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.js$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    ...browser,
    headless: true,
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
  },
  metadata: { port: PORT },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    env: { VITE_MOCK_API: '1' },
    url: `http://127.0.0.1:${PORT}/dev/host.html`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
