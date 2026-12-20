import { defineConfig, devices } from "@playwright/test";

/**
 * E2E sobre el build estático. El backend se simula con interceptación de red
 * (page.route) solo dentro de los tests; el sitio publicado nunca usa mocks.
 * PW_CHROME_PATH permite usar un Chrome del sistema cuando no se pueden descargar navegadores.
 */
const executablePath = process.env.PW_CHROME_PATH;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4321/mercadofake/",
    trace: "retain-on-failure",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "pnpm --filter @mercadofake/web exec astro preview --port 4321",
    url: "http://localhost:4321/mercadofake/",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
