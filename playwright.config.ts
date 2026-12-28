import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  timeout: 15000,
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 1280, height: 800 },
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: {
    command: 'pnpm vite --mode testdesk',
    env: { CHOKIDAR_USEPOLLING: '1' },
    url: 'http://localhost:1420',
    reuseExistingServer: false,
  },
})
