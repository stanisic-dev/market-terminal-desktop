import { defineConfig, devices } from "@playwright/test";

/**
 * The UI is tested in Chromium against the production build of `ui/`. Tests inject a fake
 * `__TAURI_INTERNALS__` bridge (e2e/fake-tauri.ts) so the shell runs its native code path and the
 * test drives what "Rust" answers; the ticker's exchange sockets are replaced with
 * `page.routeWebSocket`, so nothing touches the network.
 * `PW_CHROMIUM_PATH` lets a machine with a pre-installed Chromium skip `playwright install`.
 */
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: "npm run preview -w @mtd/ui",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
