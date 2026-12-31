import { createHash } from 'node:crypto'

import { defineConfig } from '@playwright/test'

const isCI = !!process.env.CI
// Each checkout has a port of its own, so that several can be tested at once.
const checkout = createHash('sha1')
  .update(import.meta.dirname)
  .digest()
const port = 20_000 + (checkout.readUInt16BE() % 10_000)
const url = `http://127.0.0.1:${port}`
// Ignore the lock: another preview may be running, on another port.
const serve = `pnpm exec astro preview --host 127.0.0.1 --port ${port} --ignore-lock`

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  // A retry records a trace; a test that only passes on retry is reported flaky.
  retries: isCI ? 1 : 0,
  // A dot for each test when nobody is watching: agents read every line.
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : process.stdout.isTTY
      ? 'list'
      : 'dot',
  use: {
    baseURL: url,
    // Full Chromium rather than the cut-down headless shell.
    channel: 'chromium',
    trace: isCI ? 'on-first-retry' : 'retain-on-failure',
  },
  webServer: {
    // CI has just built the site. Locally, build first so that a pass is always
    // about the current code.
    command: isCI ? serve : `pnpm build && ${serve}`,
    url,
    timeout: 120_000,
  },
})
