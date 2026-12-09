/** The always-on-top mini ticker window. */
import "./styles.css";
import { nextDelayMs } from "./backoff";
import { binanceUrl, bybitSubscribe, History, parseBinance, parseBybit, sparkPath, type Quote } from "./feeds";
import { baseOf, formatPct, formatPrice } from "./format";
import { getBridge } from "./ipc";
import { icon, iconSprite } from "./icons";
import { applyTheme } from "./theme";
import type { Settings } from "./types";

const bridge = getBridge();
document.documentElement.classList.add("ticker-page");
document.body.insertAdjacentHTML(
  "afterbegin",
  `${iconSprite()}
  <header class="tk-bar" data-tauri-drag-region>
    <span class="tk-dot" data-dot data-tauri-drag-region></span>
    <span class="tk-venue" data-venue data-tauri-drag-region></span>
    <button type="button" class="icon-btn sm" data-act="pin" aria-pressed="true" aria-label="Always on top" title="Always on top">${icon("pin")}</button>
    <button type="button" class="icon-btn sm" data-act="close" aria-label="Close ticker" title="Close ticker">${icon("close")}</button>
  </header>
  <ul class="tk-rows" data-rows></ul>`,
);

const rows = document.querySelector<HTMLUListElement>("[data-rows]")!;
const dot = document.querySelector<HTMLElement>("[data-dot]")!;
let settings: Settings;
let ws: WebSocket | undefined;
let attempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
const quotes = new Map<string, Quote>();
const history = new History();

function setStatus(s: "live" | "connecting" | "down", text: string): void {
  dot.dataset.state = s;
  dot.title = text;
}

function buildRows(): void {
  rows.innerHTML = settings.ticker.symbols
    .map(
      (s) => `<li class="tk-row" data-sym="${s}">
        <span class="tk-sym">${baseOf(s)}</span>
        <svg class="tk-spark" viewBox="0 0 64 22" preserveAspectRatio="none" aria-hidden="true"><path d=""/></svg>
        <span class="tk-price">—</span>
        <span class="tk-chg"><span class="tk-arrow"></span><span class="tk-pct">—</span></span>
      </li>`,
    )
    .join("");
}

function paint(q: Quote): void {
  const li = rows.querySelector<HTMLElement>(`[data-sym="${q.symbol}"]`);
  if (!li) return;
  const prev = li.dataset.last ? Number(li.dataset.last) : q.last;
  li.dataset.last = String(q.last);
  const price = li.querySelector<HTMLElement>(".tk-price")!;
  price.textContent = formatPrice(q.last);
  if (q.last !== prev) {
    price.classList.remove("tick-up", "tick-down");
    void price.offsetWidth;
    price.classList.add(q.last > prev ? "tick-up" : "tick-down");
  }
  const dir = q.changePct >= 0 ? "up" : "down";
  li.dataset.dir = dir;
  li.querySelector(".tk-arrow")!.innerHTML = icon(dir, "ico xs");
  li.querySelector(".tk-pct")!.textContent = formatPct(q.changePct);
  li.querySelector("path")!.setAttribute("d", sparkPath(history.get(q.symbol), 64, 22));
}

function connect(): void {
  clearTimeout(reconnectTimer);
  ws?.close();
  const gen = ++generation;
  const { venue, symbols } = settings.ticker;
  setStatus("connecting", "Connecting…");
  const sock = new WebSocket(venue === "binance" ? binanceUrl(symbols) : "wss://stream.bybit.com/v5/public/linear");
  ws = sock;
  let ping: ReturnType<typeof setInterval> | undefined;
  sock.onopen = () => {
    if (gen !== generation) return;
    attempt = 0;
    setStatus("live", `Live · ${venue}`);
    if (venue === "bybit") {
      sock.send(bybitSubscribe(symbols));
      ping = setInterval(() => sock.readyState === WebSocket.OPEN && sock.send('{"op":"ping"}'), 20_000);
    }
  };
  sock.onmessage = (ev) => {
    if (gen !== generation) return;
    const q = venue === "binance" ? parseBinance(String(ev.data)) : parseBybit(String(ev.data), quotes);
    if (!q) return;
    quotes.set(q.symbol, q);
    history.push(q);
    paint(q);
  };
  sock.onclose = () => {
    clearInterval(ping);
    if (gen !== generation) return;
    const delay = nextDelayMs(attempt++, Math.random());
    setStatus("down", `Reconnecting in ${Math.ceil(delay / 1000)} s`);
    reconnectTimer = setTimeout(connect, delay);
  };
  sock.onerror = () => sock.close();
}

function apply(s: Settings): void {
  const prev = settings;
  settings = s;
  applyTheme(s.theme);
  document.querySelector("[data-venue]")!.textContent = s.ticker.venue === "binance" ? "Binance USD-M" : "Bybit linear";
  document.querySelector('[data-act="pin"]')!.setAttribute("aria-pressed", String(s.ticker.alwaysOnTop));
  const feedChanged =
    !prev || prev.ticker.venue !== s.ticker.venue || prev.ticker.symbols.join() !== s.ticker.symbols.join();
  if (feedChanged) {
    quotes.clear();
    buildRows();
    connect();
  }
}

document.addEventListener("click", async (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "close") apply(await bridge.setTicker(false));
  if (act === "pin") apply(await bridge.setTickerOnTop(!settings.ticker.alwaysOnTop));
});

// Pause the socket while the window is hidden: the ticker is meant to be short-lived and cheap.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    generation++;
    clearTimeout(reconnectTimer);
    ws?.close();
    setStatus("down", "Paused");
  } else if (settings) connect();
});

void (async () => {
  const { settings: s } = await bridge.getSettings();
  apply(s);
  await bridge.onSettings(apply);
})();
