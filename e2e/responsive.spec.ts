import { expect, test } from "@playwright/test";
import { installFakeTauri, routeTerminal } from "./fake-tauri";

const WIDTHS = [360, 390, 768, 1024, 1440, 1920];
const THEMES = ["dark", "light"] as const;

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`shell ${theme} @ ${width}px: no overflow, no console errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("requestfailed", (r) => errors.push(`failed ${r.url()}`));
      await page.setViewportSize({ width, height: 800 });
      await routeTerminal(page);
      await installFakeTauri(page, {
        settings: { theme },
        connection: { kind: "offline", attempt: 2, retryInMs: 4000, error: "host not found" },
      });
      await page.goto("/");
      await expect(page.locator('[data-overlay="offline"]')).toBeVisible();
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await overflow()).toBeLessThanOrEqual(0);
      // Every title-bar control stays inside the window.
      for (const name of ["Settings", "Theme", "Mini ticker", "Reload terminal"]) {
        const box = (await page.locator(".bar").getByRole("button", { name, exact: true }).boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await page.locator(".bar").getByRole("button", { name: "Settings", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Settings" });
      await expect(dlg).toBeVisible();
      const d = (await dlg.boundingBox())!;
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x + d.width).toBeLessThanOrEqual(width + 0.5);
      expect(await overflow()).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
}
