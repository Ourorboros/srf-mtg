// @ts-check
const { defineConfig, devices } = require('@playwright/test');

const PORT = 4173;
// Locally you can point at an installed Chrome with CHROME_PATH=/path/to/chrome.
const launchOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The app is built for an iPad in landscape.
    viewport: { width: 1180, height: 820 },
    hasTouch: true,
    launchOptions,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'ipad-landscape', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: `node tests/server.mjs`,
      env: { PORT: String(PORT) },
      url: `http://localhost:${PORT}/index.html`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // A real MQTT broker over WebSocket, standing in for HiveMQ Cloud in the Turn Puck tests.
      command: `node tests/broker.mjs`,
      env: { BROKER_PORT: '4174' },
      url: 'http://localhost:4174/',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
