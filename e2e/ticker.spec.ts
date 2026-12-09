import { expect, test } from "@playwright/test";
import { fakeCalls, installFakeTauri } from "./fake-tauri";

test("Binance miniTicker stream fills the rows", async ({ page }) => {
  await installFakeTauri(page, {
    settings: { ticker: { enabled: true, alwaysOnTop: true, venue: "binance", symbols: ["BTCUSDT", "ETHUSDT"] } },
  });
  let url = "";
  await page.routeWebSocket(/fstream\.binance\.com/, (ws) => {
    url = ws.url();
    const send = (s: string, o: number, c: number, E: number) =>
      ws.send(
        JSON.stringify({
          stream: `${s.toLowerCase()}@miniTicker`,
          data: { e: "24hrMiniTicker", E, s, o: String(o), c: String(c) },
        }),
      );
    send("BTCUSDT", 100000, 101250, 1);
    send("ETHUSDT", 3500, 3430, 2);
    setTimeout(() => send("BTCUSDT", 100000, 101300, 5000), 200);
  });
  await page.goto("/ticker.html");
  await expect(page.locator("[data-venue]")).toHaveText("Binance USD-M");
  const btc = page.locator('[data-sym="BTCUSDT"]');
  await expect(btc.locator(".tk-sym")).toHaveText("BTC");
  await expect(btc.locator(".tk-price")).toHaveText("101,300.0");
  await expect(btc.locator(".tk-pct")).toHaveText("+1.30 %");
  await expect(btc).toHaveAttribute("data-dir", "up");
  const eth = page.locator('[data-sym="ETHUSDT"]');
  await expect(eth.locator(".tk-pct")).toHaveText("−2.00 %");
  await expect(eth).toHaveAttribute("data-dir", "down");
  await expect(page.locator("[data-dot]")).toHaveAttribute("data-state", "live");
  expect(url).toContain("btcusdt@miniTicker/ethusdt@miniTicker");
});

test("Bybit snapshot + delta, pin and close", async ({ page }) => {
  await installFakeTauri(page, {
    settings: { ticker: { enabled: true, alwaysOnTop: true, venue: "bybit", symbols: ["SOLUSDT"] } },
  });
  let subscribed: unknown;
  await page.routeWebSocket(/stream\.bybit\.com/, (ws) => {
    ws.onMessage((m) => {
      const msg = JSON.parse(String(m));
      if (msg.op !== "subscribe") return;
      subscribed = msg;
      ws.send(
        JSON.stringify({
          topic: "tickers.SOLUSDT",
          type: "snapshot",
          ts: 1,
          data: { lastPrice: "187.42", price24hPcnt: "0.031" },
        }),
      );
      ws.send(JSON.stringify({ topic: "tickers.SOLUSDT", type: "delta", ts: 2, data: { lastPrice: "187.51" } }));
    });
  });
  await page.goto("/ticker.html");
  const sol = page.locator('[data-sym="SOLUSDT"]');
  await expect(sol.locator(".tk-price")).toHaveText("187.51");
  await expect(sol.locator(".tk-pct")).toHaveText("+3.10 %");
  expect(subscribed).toEqual({ op: "subscribe", args: ["tickers.SOLUSDT"] });

  await page.getByRole("button", { name: "Always on top" }).click();
  await expect(page.getByRole("button", { name: "Always on top" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Close ticker" }).click();
  const cmds = await fakeCalls(page);
  expect(cmds.find((c) => c.cmd === "set_ticker_on_top")?.args).toEqual({ onTop: false });
  expect(cmds.find((c) => c.cmd === "set_ticker")?.args).toEqual({ enabled: false });
});
