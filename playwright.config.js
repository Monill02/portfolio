const { defineConfig, devices } = require('@playwright/test');
const PORT = 4173;
// The site is WebGL-heavy and CI has no GPU: SwiftShader gives software WebGL. PW_CHROMIUM can point at a local browser.
const launchOptions = { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
if (process.env.PW_CHROMIUM) launchOptions.executablePath = process.env.PW_CHROMIUM;
module.exports = defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' } },
  fullyParallel: false,
  workers: 1,                       // timing-sensitive: one browser at a time so the perf numbers mean something
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, launchOptions, trace: 'off' },
  webServer: { command: 'node tests/static-server.js', url: `http://localhost:${PORT}/`, reuseExistingServer: !process.env.CI, env: { PORT: String(PORT) } },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
});
