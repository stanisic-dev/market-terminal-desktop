import type { Page } from "@playwright/test";
import type { Settings } from "../ui/src/types";

export const BASE_SETTINGS: Settings = {
  terminalUrl: "https://terminal.example/market-terminal/",
  closeToTray: true,
  startHidden: false,
  theme: "dark",
  healthIntervalSecs: 30,
  ticker: {
    enabled: false,
    alwaysOnTop: true,
    venue: "binance",
    symbols: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "HYPEUSDT"],
  },
};

export interface FakeOptions {
  settings?: Partial<Settings>;
  /** Field errors `save_settings` answers with when the URL contains this text. */
  rejectUrlContaining?: string;
  connection?: unknown;
}

/**
 * Install a stand-in for Tauri's IPC bridge before any page script runs. It answers the app's
 * commands from an in-page state object and lets the test emit events (`window.__fake.emit`).
 * Every call is recorded in `window.__fake.calls`.
 */
export async function installFakeTauri(page: Page, opts: FakeOptions = {}): Promise<void> {
  const settings = { ...BASE_SETTINGS, ...opts.settings };
  await page.addInitScript(
    ({ settings, rejectUrlContaining, connection }) => {
      type Cb = (e: { event: string; id: number; payload: unknown }) => void;
      const callbacks = new Map<number, Cb>();
      const listeners = new Map<string, number[]>();
      let nextId = 1;
      const state = {
        settings: structuredClone(settings),
        connection: (connection ?? { kind: "checking" }) as unknown,
        calls: [] as { cmd: string; args: unknown }[],
      };
      const emit = (event: string, payload: unknown) => {
        for (const id of listeners.get(event) ?? []) callbacks.get(id)?.({ event, id, payload });
      };
      const fake = {
        state,
        get calls() {
          return state.calls;
        },
        emit,
        setConnection(c: unknown) {
          state.connection = c;
          emit("connection", c);
        },
      };
      (window as unknown as Record<string, unknown>).__fake = fake;
      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
        transformCallback(cb: Cb) {
          const id = nextId++;
          callbacks.set(id, cb);
          return id;
        },
        unregisterCallback(id: number) {
          callbacks.delete(id);
        },
        async invoke(cmd: string, args: Record<string, unknown> = {}) {
          if (!cmd.startsWith("plugin:")) state.calls.push({ cmd, args });
          switch (cmd) {
            case "plugin:event|listen": {
              const list = listeners.get(args.event as string) ?? [];
              list.push(args.handler as number);
              listeners.set(args.event as string, list);
              return args.handler;
            }
            case "plugin:event|unlisten":
              return null;
            case "get_settings":
              return { settings: state.settings, repairs: [] };
            case "save_settings": {
              const next = args.settings as typeof settings;
              if (rejectUrlContaining && next.terminalUrl.includes(rejectUrlContaining)) {
                throw [
                  { field: "terminalUrl", message: "only https:// URLs are allowed (http:// is fine for localhost)" },
                ];
              }
              state.settings = next;
              emit("settings", next);
              return next;
            }
            case "set_ticker":
              state.settings = {
                ...state.settings,
                ticker: { ...state.settings.ticker, enabled: args.enabled as boolean },
              };
              emit("settings", state.settings);
              return state.settings;
            case "set_ticker_on_top":
              state.settings = {
                ...state.settings,
                ticker: { ...state.settings.ticker, alwaysOnTop: args.onTop as boolean },
              };
              emit("settings", state.settings);
              return state.settings;
            case "connection_state":
              return state.connection;
            case "app_info":
              return { version: "1.0.0", tauri: "2.x", platform: "linux" };
            default:
              return null;
          }
        },
      };
    },
    { settings, rejectUrlContaining: opts.rejectUrlContaining ?? null, connection: opts.connection ?? null },
  );
}

/** Serve a stand-in terminal page for the frame. */
export async function routeTerminal(page: Page): Promise<void> {
  await page.route("https://terminal.example/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body style="margin:0;background:#02050b;color:#e6eefc;font:16px sans-serif;display:grid;place-items:center;height:100vh"><h1 id="t">TERMINAL LOADED</h1></body></html>`,
    }),
  );
}

export const fakeCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fake: { calls: { cmd: string; args: unknown }[] } }).__fake.calls);

export const emit = (page: Page, event: string, payload: unknown) =>
  page.evaluate(
    ([e, p]) =>
      (window as unknown as { __fake: { emit: (e: string, p: unknown) => void } }).__fake.emit(e as string, p),
    [event, payload] as const,
  );
