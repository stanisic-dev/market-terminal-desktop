import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("preview bridge", () => {
  it("is used outside Tauri, probes the URL and persists settings", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);
    const { getBridge, isNative } = await import("../src/ipc");
    expect(isNative()).toBe(false);
    const b = getBridge();
    expect(b.native).toBe(false);
    const seen: string[] = [];
    await b.onConnection((s) => seen.push(s.kind));
    const reloads = vi.fn();
    await b.onReload(reloads);
    await vi.waitFor(() => expect(seen).toContain("online"));
    expect(reloads).toHaveBeenCalledOnce();

    const { settings } = await b.getSettings();
    const saved = await b.setTicker(true);
    expect(saved.ticker.enabled).toBe(true);
    expect(JSON.parse(localStorage.getItem("mtd.preview.settings")!).ticker.enabled).toBe(true);
    expect((await b.setTickerOnTop(false)).ticker.alwaysOnTop).toBe(false);
    await expect(b.saveSettings({ ...settings, terminalUrl: "ftp://x" })).rejects.toThrow(/https/);
    expect((await b.appInfo()).platform).toBe("browser");
  });

  it("goes offline with backoff when the probe fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { getBridge } = await import("../src/ipc");
    const b = getBridge();
    await vi.waitFor(async () => expect((await b.connection()).kind).toBe("offline"));
    const s = await b.connection();
    expect(s).toMatchObject({ kind: "offline", attempt: 1, error: "network error" });
  });
});

describe("native bridge", () => {
  it("maps every call to its Tauri command and turns field errors into SettingsRejected", async () => {
    const calls: [string, unknown][] = [];
    const callbacks = new Map<number, (e: unknown) => void>();
    let nextId = 1;
    const internals = {
      transformCallback: (cb: (e: unknown) => void) => {
        const id = nextId++;
        callbacks.set(id, cb);
        return id;
      },
      invoke: async (cmd: string, args: Record<string, unknown>) => {
        calls.push([cmd, args]);
        if (cmd === "save_settings") throw [{ field: "terminalUrl", message: "bad" }];
        if (cmd === "plugin:event|listen") return 1;
        if (cmd === "connection_state") return { kind: "online", latencyMs: 3 };
        return {};
      },
    };
    vi.stubGlobal("__TAURI_INTERNALS__", internals);
    Object.assign(window, { __TAURI_INTERNALS__: internals });
    const { getBridge, isNative, SettingsRejected } = await import("../src/ipc");
    expect(isNative()).toBe(true);
    const b = getBridge();
    expect(b.native).toBe(true);
    await b.getSettings();
    await b.setTicker(true);
    await b.setTickerOnTop(false);
    expect(await b.connection()).toEqual({ kind: "online", latencyMs: 3 });
    await b.retryNow();
    await b.networkChanged(false);
    await b.appInfo();
    const got: unknown[] = [];
    await b.onConnection((s) => got.push(s));
    await b.onSettings((s) => got.push(s));
    await b.onReload(() => got.push("reload"));
    await b.onOpenSettings(() => got.push("settings"));
    for (const cb of callbacks.values()) cb({ event: "x", id: 1, payload: "p" });
    expect(got).toEqual(["p", "p", "reload", "settings"]);
    await expect(b.saveSettings({} as never)).rejects.toBeInstanceOf(SettingsRejected);
    expect(calls.map((c) => c[0]).filter((c) => !c.startsWith("plugin:"))).toEqual([
      "get_settings",
      "set_ticker",
      "set_ticker_on_top",
      "connection_state",
      "retry_now",
      "network_changed",
      "app_info",
      "save_settings",
    ]);
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });
});
