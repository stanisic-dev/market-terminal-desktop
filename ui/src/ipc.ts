/**
 * The bridge between the web UI and the Rust side.
 *
 * Inside the desktop app every call goes to a Tauri command. Opened in a normal browser
 * (`npm run ui:dev`, the e2e suite without an injected bridge) the same functions fall back to a
 * small "preview" implementation: settings in localStorage and a fetch-based reachability check.
 * That keeps the UI developable without a Rust toolchain; the preview banner says so.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { nextDelayMs } from "./backoff";
import {
  DEFAULT_SETTINGS,
  type AppInfo,
  type ConnectionState,
  type FieldError,
  type LoadedSettings,
  type Settings,
} from "./types";

export const isNative = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export class SettingsRejected extends Error {
  constructor(readonly errors: FieldError[]) {
    super(errors.map((e) => e.message).join("; "));
  }
}

export interface Bridge {
  native: boolean;
  getSettings(): Promise<LoadedSettings>;
  saveSettings(s: Settings): Promise<Settings>;
  setTicker(enabled: boolean): Promise<Settings>;
  setTickerOnTop(onTop: boolean): Promise<Settings>;
  connection(): Promise<ConnectionState>;
  retryNow(): Promise<void>;
  networkChanged(online: boolean): Promise<void>;
  appInfo(): Promise<AppInfo>;
  onConnection(cb: (s: ConnectionState) => void): Promise<UnlistenFn>;
  onSettings(cb: (s: Settings) => void): Promise<UnlistenFn>;
  onReload(cb: () => void): Promise<UnlistenFn>;
  /** Tray menu → "Settings…". */
  onOpenSettings(cb: () => void): Promise<UnlistenFn>;
}

const nativeBridge: Bridge = {
  native: true,
  getSettings: () => invoke<LoadedSettings>("get_settings"),
  async saveSettings(settings) {
    try {
      return await invoke<Settings>("save_settings", { settings });
    } catch (e) {
      if (Array.isArray(e)) throw new SettingsRejected(e as FieldError[]);
      throw e;
    }
  },
  setTicker: (enabled) => invoke<Settings>("set_ticker", { enabled }),
  setTickerOnTop: (onTop) => invoke<Settings>("set_ticker_on_top", { onTop }),
  connection: () => invoke<ConnectionState>("connection_state"),
  retryNow: () => invoke<void>("retry_now"),
  networkChanged: (online) => invoke<void>("network_changed", { online }),
  appInfo: () => invoke<AppInfo>("app_info"),
  onConnection: (cb) => listen<ConnectionState>("connection", (e) => cb(e.payload)),
  onSettings: (cb) => listen<Settings>("settings", (e) => cb(e.payload)),
  onReload: (cb) => listen<null>("reload-terminal", () => cb()),
  onOpenSettings: (cb) => listen<null>("open-settings", () => cb()),
};

// ---------------------------------------------------------------- preview (plain browser)

const KEY = "mtd.preview.settings";

function previewLoad(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* fall through */
  }
  return structuredClone(DEFAULT_SETTINGS);
}

/** The same checks the Rust side makes, kept deliberately short. */
export function previewValidate(s: Settings): FieldError[] {
  const errors: FieldError[] = [];
  let url: URL | null = null;
  try {
    const raw = s.terminalUrl.trim();
    url = new URL(raw.includes("://") ? raw : `https://${raw}`);
  } catch {
    errors.push({ field: "terminalUrl", message: "that is not a valid URL" });
  }
  if (url) {
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
      errors.push({ field: "terminalUrl", message: "only https:// URLs are allowed (http:// is fine for localhost)" });
    }
  }
  if (!(s.healthIntervalSecs >= 10 && s.healthIntervalSecs <= 600)) {
    errors.push({ field: "healthIntervalSecs", message: "pick a value between 10 and 600 seconds" });
  }
  if (s.ticker.symbols.length === 0) errors.push({ field: "ticker.symbols", message: "add at least one symbol" });
  return errors;
}

function createPreviewBridge(): Bridge {
  let settings = previewLoad();
  let state: ConnectionState = { kind: "checking" };
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const conn = new Set<(s: ConnectionState) => void>();
  const sets = new Set<(s: Settings) => void>();
  const reloads = new Set<() => void>();
  const set = (s: ConnectionState) => {
    state = s;
    conn.forEach((cb) => cb(s));
  };
  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(probe, ms);
  };
  async function probe() {
    const started = performance.now();
    try {
      await fetch(settings.terminalUrl, { mode: "no-cors", cache: "no-store" });
      const wasOnline = state.kind === "online" || state.kind === "unstable";
      attempt = 0;
      set({ kind: "online", latencyMs: Math.round(performance.now() - started) });
      if (!wasOnline) reloads.forEach((cb) => cb());
      schedule(settings.healthIntervalSecs * 1000);
    } catch {
      const delay = nextDelayMs(attempt, Math.random());
      attempt += 1;
      set({ kind: "offline", attempt, retryInMs: delay, error: "network error" });
      schedule(delay);
    }
  }
  const persist = () => {
    localStorage.setItem(KEY, JSON.stringify(settings));
    sets.forEach((cb) => cb(settings));
  };
  queueMicrotask(probe);
  return {
    native: false,
    getSettings: async () => ({ settings, repairs: [] }),
    async saveSettings(next) {
      const errors = previewValidate(next);
      if (errors.length) throw new SettingsRejected(errors);
      const urlChanged = next.terminalUrl !== settings.terminalUrl;
      settings = structuredClone(next);
      persist();
      if (urlChanged) {
        attempt = 0;
        set({ kind: "checking" });
        void probe();
      }
      return settings;
    },
    async setTicker(enabled) {
      settings = { ...settings, ticker: { ...settings.ticker, enabled } };
      persist();
      return settings;
    },
    async setTickerOnTop(onTop) {
      settings = { ...settings, ticker: { ...settings.ticker, alwaysOnTop: onTop } };
      persist();
      return settings;
    },
    connection: async () => state,
    async retryNow() {
      void probe();
    },
    async networkChanged(online) {
      if (online) void probe();
    },
    appInfo: async () => ({ version: "preview", tauri: "-", platform: "browser" }),
    onConnection: async (cb) => (conn.add(cb), () => conn.delete(cb)),
    onSettings: async (cb) => (sets.add(cb), () => sets.delete(cb)),
    onReload: async (cb) => (reloads.add(cb), () => reloads.delete(cb)),
    onOpenSettings: async () => () => undefined,
  };
}

let bridge: Bridge | undefined;
export function getBridge(): Bridge {
  bridge ??= isNative() ? nativeBridge : createPreviewBridge();
  return bridge;
}
