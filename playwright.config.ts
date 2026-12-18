import { defineConfig, devices } from '@playwright/test'

// E2E against the local fakes only (npm run dev:local). Port 3417.
// E2E_SERVER_CMD lets the same suite run against the production build:
//   E2E_SERVER_CMD="npm run start:local" npx playwright test
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3417',
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 900 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: process.env.E2E_SERVER_CMD || 'npm run dev:local',
    url: 'http://127.0.0.1:3417/',
    timeout: 180_000,
    reuseExistingServer: process.env.E2E_REUSE === '1',
    stdout: 'pipe',
    stderr: 'pipe',
  },
})
