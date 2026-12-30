import { defineConfig } from '@playwright/test'

// Plain functions, the Worker and the card generator: no browser and no build, so
// this answers in seconds. Everything that needs the built site is in tests/e2e.
export default defineConfig({
  testDir: './tests/unit',
  outputDir: './test-results/unit',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : process.stdout.isTTY ? 'list' : 'dot',
})
