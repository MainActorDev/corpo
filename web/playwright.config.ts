import { defineConfig } from '@playwright/test'
import { pickBase } from './e2e/support/ports.ts'

// The workers get this from here, so a run has ports of its own.
process.env.CORPO_E2E_PORTS ??= pickBase()

// Each test starts its own server on a folder of its own, so tests share nothing but the built web app.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { channel: 'chrome', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
})
