import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: 'http://127.0.0.1:4329',
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    command: 'pnpm exec sirv dist --host 127.0.0.1 --port 4329 --quiet',
    url: 'http://127.0.0.1:4329',
  },
})
