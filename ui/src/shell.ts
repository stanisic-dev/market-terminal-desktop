/** Main window: title bar, terminal frame, connection overlay, settings. */
import "./styles.css";
import { statusView, retryProgress } from "./connection-view";
import { hostOf } from "./format";
import { getBridge } from "./ipc";
import { icon, iconSprite } from "./icons";
import { SettingsDialog } from "./settings-form";
import { applyTheme, nextTheme } from "./theme";
import type { ConnectionState, Settings } from "./types";
import { toast } from "./ui";

const bridge = getBridge();

document.body.insertAdjacentHTML(
  "afterbegin",
  `${iconSprite()}
  <header class="bar" data-tauri-drag-region>
    <div class="brand" data-tauri-drag-region>${icon("logo", "ico logo")}<span class="title">Market Terminal</span>
      <span class="host" data-host title=""></span></div>
    <div class="status" data-status role="status" aria-live="polite"><span class="status-ico"></span><span class="status-label">Connecting…</span></div>
    <nav class="actions" aria-label="Window actions">
      <button type="button" class="icon-btn" data-act="reload" aria-label="Reload terminal" title="Reload terminal (Ctrl+R)">${icon("reload")}</button>
      <button type="button" class="icon-btn" data-act="ticker" aria-pressed="false" aria-label="Mini ticker" title="Mini ticker (Ctrl+T)">${icon("ticker")}</button>
      <button type="button" class="icon-btn" data-act="theme" aria-label="Theme" title="Theme">${icon("monitor")}</button>
      <button type="button" class="icon-btn" data-act="settings" aria-label="Settings" title="Settings (Ctrl+,)">${icon("gear")}</button>
    </nav>
  </header>
  <div class="preview-note" data-preview hidden>${icon("info")}<span>Browser preview: settings are stored in this browser and the tray, window and ticker controls are inactive. Run <code>npm run dev</code> for the desktop app.</span></div>
  <main class="stage">
    <iframe class="terminal" data-frame title="market-terminal" allow="clipboard-write; fullscreen" referrerpolicy="no-referrer" hidden></iframe>
    <div class="banner" data-banner hidden>${icon("wave")}<span></span></div>
    <section class="overlay" data-overlay="checking" hidden>
      <div class="card"><span class="orb busy">${icon("spinner", "ico spin")}</span><h1>Connecting to the terminal</h1><p data-checking-host></p></div>
    </section>
    <section class="overlay" data-overlay="offline" hidden>
      <div class="card"><span class="orb down">${icon("plug")}</span>
        <h1>Can't reach the terminal</h1>
        <p data-offline-detail></p>
        <div class="progress" aria-hidden="true"><span data-progress></span></div>
        <div class="card-actions">
          <button type="button" class="btn primary" data-act="retry">${icon("reload")}<span>Retry now</span></button>
          <button type="button" class="btn ghost" data-act="settings">${icon("gear")}<span>Settings</span></button>
        </div>
        <p class="hint small">The app keeps trying with growing pauses (1 s → 1 min) and reloads the terminal as soon as it answers.</p>
      </div>
    </section>
  </main>
  <div class="modal-root" data-settings hidden></div>`,
);

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const frame = $<HTMLIFrameElement>("[data-frame]");
let settings: Settings;
let state: ConnectionState = { kind: "checking" };
let retryAt = 0;
let everLoaded = false;
let loadedUrl = "";

const dialog = new SettingsDialog($("[data-settings]"), bridge, (s) => applySettings(s));

function loadTerminal(force = false): void {
  if (!settings) return;
  if (!force && loadedUrl === settings.terminalUrl && everLoaded) return;
  loadedUrl = settings.terminalUrl;
  frame.src = settings.terminalUrl;
  everLoaded = true;
  render();
}

function applySettings(s: Settings): void {
  const urlChanged = settings && s.terminalUrl !== settings.terminalUrl;
  settings = s;
  applyTheme(s.theme);
  const host = $("[data-host]");
  host.textContent = hostOf(s.terminalUrl);
  host.title = s.terminalUrl;
  $("[data-checking-host]").textContent = hostOf(s.terminalUrl);
  $('[data-act="ticker"]').setAttribute("aria-pressed", String(s.ticker.enabled));
  const themeBtn = $('[data-act="theme"]');
  themeBtn.innerHTML = icon(s.theme === "system" ? "monitor" : s.theme === "dark" ? "moon" : "sun");
  themeBtn.title = `Theme: ${s.theme}`;
  if (urlChanged) everLoaded = false;
  render();
}

function onConnection(next: ConnectionState): void {
  state = next;
  retryAt = next.kind === "offline" ? Date.now() + next.retryInMs : 0;
  render();
}

function render(): void {
  const v = statusView(state, Date.now(), retryAt, everLoaded);
  const st = $("[data-status]");
  st.dataset.tone = v.tone;
  st.querySelector(".status-ico")!.innerHTML = icon(v.icon, v.icon === "spinner" ? "ico spin" : "ico");
  st.querySelector(".status-label")!.textContent = v.label;
  frame.hidden = !v.showTerminal || !everLoaded;
  document.querySelectorAll<HTMLElement>("[data-overlay]").forEach((o) => (o.hidden = o.dataset.overlay !== v.overlay));
  $("[data-offline-detail]").textContent = v.detail;
  $<HTMLElement>("[data-progress]").style.transform = `scaleX(${retryProgress(state, Date.now(), retryAt)})`;
  const banner = $("[data-banner]");
  banner.hidden = state.kind !== "unstable";
  if (state.kind === "unstable") banner.querySelector("span")!.textContent = v.detail;
}

async function openSettings(): Promise<void> {
  const info = await bridge.appInfo();
  dialog.open(settings, `market-terminal-desktop ${info.version} · Tauri ${info.tauri} · ${info.platform}`);
}

document.addEventListener("click", async (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>(".bar [data-act], .overlay [data-act]")?.dataset.act;
  if (!act) return;
  if (act === "settings") void openSettings();
  if (act === "retry") await bridge.retryNow();
  if (act === "reload") {
    if (state.kind === "online" || state.kind === "unstable") loadTerminal(true);
    else await bridge.retryNow();
  }
  if (act === "ticker") {
    const s = await bridge.setTicker(!settings.ticker.enabled);
    applySettings(s);
    toast(s.ticker.enabled ? "Mini ticker on" : "Mini ticker off", "info", 1800);
  }
  if (act === "theme") {
    const s = await bridge.saveSettings({ ...settings, theme: nextTheme(settings.theme) });
    applySettings(s);
  }
});

document.addEventListener("keydown", (e) => {
  if (dialog.isOpen) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === ",") {
    e.preventDefault();
    void openSettings();
  } else if (mod && e.key.toLowerCase() === "r") {
    e.preventDefault();
    $('[data-act="reload"]').click();
  } else if (mod && e.key.toLowerCase() === "t") {
    e.preventDefault();
    $('[data-act="ticker"]').click();
  }
});

window.addEventListener("online", () => void bridge.networkChanged(true));
window.addEventListener("offline", () => void bridge.networkChanged(false));
window
  .matchMedia?.("(prefers-color-scheme: dark)")
  .addEventListener("change", () => settings && applyTheme(settings.theme));
setInterval(() => state.kind === "offline" && render(), 250);

async function boot(): Promise<void> {
  $("[data-preview]").hidden = bridge.native;
  const loaded = await bridge.getSettings();
  applySettings(loaded.settings);
  for (const r of loaded.repairs) toast(`Settings: ${r.message}`, "warn", 6000);
  await bridge.onSettings(applySettings);
  await bridge.onReload(() => loadTerminal(true));
  await bridge.onOpenSettings(() => !dialog.isOpen && void openSettings());
  await bridge.onConnection((s) => {
    onConnection(s);
    if (s.kind === "online" && !everLoaded) loadTerminal();
  });
  const now = await bridge.connection();
  onConnection(now);
  if (now.kind === "online") loadTerminal();
}

void boot();
