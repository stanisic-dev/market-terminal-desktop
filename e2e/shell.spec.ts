import { expect, test } from "@playwright/test";
import { emit, fakeCalls, installFakeTauri, routeTerminal } from "./fake-tauri";

test.beforeEach(async ({ page }) => {
  page.on("dialog", (d) => {
    throw new Error(`native dialog opened: ${d.type()}`);
  });
  await routeTerminal(page);
});

test("connects, loads the terminal frame and shows latency", async ({ page }) => {
  await installFakeTauri(page);
  await page.goto("/");
  await expect(page.locator("[data-status]")).toContainText("Connecting");
  await expect(page.locator('[data-overlay="checking"]')).toBeVisible();
  await expect(page.locator("[data-host]")).toHaveText("terminal.example/market-terminal");
  await emit(page, "connection", { kind: "online", latencyMs: 42 });
  await expect(page.locator("[data-status]")).toHaveText("Online · 42 ms");
  await expect(page.locator("[data-status]")).toHaveAttribute("data-tone", "ok");
  await expect(page.frameLocator("[data-frame]").locator("#t")).toHaveText("TERMINAL LOADED");
  await expect(page.locator('[data-overlay="checking"]')).toBeHidden();
  await expect(page.locator("[data-preview]")).toBeHidden();
});

test("unstable keeps the page, offline shows the card, recovery reloads", async ({ page }) => {
  await installFakeTauri(page, { connection: { kind: "online", latencyMs: 30 } });
  await page.goto("/");
  await expect(page.locator("[data-frame]")).toBeVisible();

  await emit(page, "connection", { kind: "unstable", error: "timed out" });
  await expect(page.locator("[data-banner]")).toContainText("timed out");
  await expect(page.locator("[data-frame]")).toBeVisible();

  await emit(page, "connection", { kind: "offline", attempt: 3, retryInMs: 8000, error: "connection refused" });
  const card = page.locator('[data-overlay="offline"]');
  await expect(card).toBeVisible();
  await expect(card).toContainText("Can't reach the terminal");
  await expect(card).toContainText("Connection refused. Attempt 3");
  await expect(page.locator("[data-status]")).toContainText(/Offline · \d s/);
  await expect(page.locator("[data-frame]")).toBeHidden();

  await card.getByRole("button", { name: "Retry now" }).click();
  expect((await fakeCalls(page)).some((c) => c.cmd === "retry_now")).toBe(true);

  await emit(page, "connection", { kind: "online", latencyMs: 55 });
  await emit(page, "reload-terminal", null);
  await expect(card).toBeHidden();
  await expect(page.frameLocator("[data-frame]").locator("#t")).toHaveText("TERMINAL LOADED");
});

test("settings: edit, server-side field error, save, Esc and tray shortcut", async ({ page }) => {
  await installFakeTauri(page, { connection: { kind: "online", latencyMs: 30 }, rejectUrlContaining: "http://bad" });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const dlg = page.getByRole("dialog", { name: "Settings" });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("market-terminal-desktop 1.0.0");

  await dlg.locator("#f-url").fill("http://bad.example/");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg.locator('[data-err="terminalUrl"]')).toContainText("only https://");
  await expect(dlg).toBeVisible();

  await dlg.locator("#f-url").fill("https://terminal.example/other/");
  await dlg.getByRole("radio", { name: "Light" }).click();
  await dlg.getByRole("radio", { name: "Bybit linear" }).click();
  await dlg.getByRole("switch", { name: "Show mini ticker" }).click();
  await dlg.getByRole("button", { name: "Remove SOLUSDT" }).click();
  await dlg.locator(".chip-input").fill("xrp");
  await dlg.locator(".chip-input").press("Enter");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.locator("#toasts")).toContainText("Settings saved");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  const saved = (await fakeCalls(page)).filter((c) => c.cmd === "save_settings").pop()!.args as {
    settings: { terminalUrl: string; ticker: { venue: string; enabled: boolean; symbols: string[] } };
  };
  expect(saved.settings.terminalUrl).toBe("https://terminal.example/other/");
  expect(saved.settings.ticker).toMatchObject({
    venue: "bybit",
    enabled: true,
    symbols: ["BTCUSDT", "ETHUSDT", "HYPEUSDT", "XRPUSDT"],
  });

  await page.keyboard.press("Control+,");
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();

  await emit(page, "open-settings", null);
  await expect(dlg).toBeVisible();
});

test("title bar: theme cycle, ticker toggle, reload", async ({ page }) => {
  await installFakeTauri(page, { connection: { kind: "online", latencyMs: 30 } });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Theme" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");

  const ticker = page.getByRole("button", { name: "Mini ticker" });
  await expect(ticker).toHaveAttribute("aria-pressed", "false");
  await ticker.click();
  await expect(ticker).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#toasts")).toContainText("Mini ticker on");

  await page.getByRole("button", { name: "Reload terminal" }).click();
  await expect(page.frameLocator("[data-frame]").locator("#t")).toHaveText("TERMINAL LOADED");
  const cmds = (await fakeCalls(page)).map((c) => c.cmd);
  expect(cmds).toContain("set_ticker");
  expect(cmds).toContain("save_settings");
});

test("browser preview mode works without the native bridge", async ({ page }) => {
  await page.route("https://stanisic-dev.github.io/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<h1>ok</h1>" }),
  );
  await page.goto("/");
  await expect(page.locator("[data-preview]")).toBeVisible();
  await expect(page.locator("[data-status]")).toContainText("Online");
});
