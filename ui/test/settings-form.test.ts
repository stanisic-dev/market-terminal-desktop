import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsRejected, previewValidate, type Bridge } from "../src/ipc";
import { normalizeSymbol, SettingsDialog } from "../src/settings-form";
import { DEFAULT_SETTINGS, type Settings } from "../src/types";

describe("normalizeSymbol", () => {
  it("matches the Rust normaliser", () => {
    for (const raw of ["btc", "BTC/USDT", "btc-usdt", " BTCUSDT ", "BTCUSDT-PERP"])
      expect(normalizeSymbol(raw)).toBe("BTCUSDT");
    expect(normalizeSymbol("1000pepe")).toBe("1000PEPEUSDT");
    for (const raw of ["", "b", "BTC.USDT", "<x>", "USDT"]) expect(normalizeSymbol(raw)).toBeNull();
  });
});

describe("previewValidate", () => {
  it("mirrors the server rules", () => {
    expect(previewValidate(DEFAULT_SETTINGS)).toEqual([]);
    const bad = { ...DEFAULT_SETTINGS, terminalUrl: "http://example.com", healthIntervalSecs: 1 };
    expect(previewValidate(bad).map((e) => e.field)).toEqual(["terminalUrl", "healthIntervalSecs"]);
    expect(previewValidate({ ...DEFAULT_SETTINGS, terminalUrl: "http://localhost:5173" })).toEqual([]);
    expect(previewValidate({ ...DEFAULT_SETTINGS, terminalUrl: "::" }).map((e) => e.field)).toEqual(["terminalUrl"]);
    expect(
      previewValidate({ ...DEFAULT_SETTINGS, ticker: { ...DEFAULT_SETTINGS.ticker, symbols: [] } })[0]!.field,
    ).toBe("ticker.symbols");
  });
});

function fakeBridge(save: (s: Settings) => Promise<Settings>): Bridge {
  return { saveSettings: vi.fn(save) } as unknown as Bridge;
}

describe("SettingsDialog", () => {
  let root: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = `<div id="root" hidden></div>`;
    root = document.getElementById("root")!;
  });

  const click = (sel: string) => root.querySelector<HTMLElement>(sel)!.click();

  it("fills the form, edits it and saves the draft", async () => {
    const onSaved = vi.fn();
    const bridge = fakeBridge(async (s) => s);
    const d = new SettingsDialog(root, bridge, onSaved);
    d.open(structuredClone(DEFAULT_SETTINGS), "about text");
    expect(d.isOpen).toBe(true);
    expect(root.querySelector<HTMLInputElement>("#f-url")!.value).toBe(DEFAULT_SETTINGS.terminalUrl);
    expect(root.querySelector("[data-about]")!.textContent).toBe("about text");
    expect(root.querySelectorAll(".chip").length).toBe(4);

    click('.switch[data-name="ticker.enabled"]');
    click('.seg[data-name="theme"] [data-value="light"]');
    click('.seg[data-name="ticker.venue"] [data-value="bybit"]');
    click('.chip-x[data-symbol="SOLUSDT"]');
    const input = root.querySelector<HTMLInputElement>(".chip-input")!;
    input.value = "xrp";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect([...root.querySelectorAll(".chip span:first-child")].map((e) => e.textContent)).toEqual([
      "BTC",
      "ETH",
      "HYPE",
      "XRP",
    ]);
    await d.save();
    const sent = (bridge.saveSettings as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Settings;
    expect(sent.theme).toBe("light");
    expect(sent.ticker).toMatchObject({
      enabled: true,
      venue: "bybit",
      symbols: ["BTCUSDT", "ETHUSDT", "HYPEUSDT", "XRPUSDT"],
    });
    expect(onSaved).toHaveBeenCalledOnce();
    expect(d.isOpen).toBe(false);
  });

  it("shows server field errors inline and stays open", async () => {
    const bridge = fakeBridge(async () => {
      throw new SettingsRejected([{ field: "terminalUrl", message: "only https:// URLs are allowed" }]);
    });
    const d = new SettingsDialog(root, bridge, vi.fn());
    d.open(structuredClone(DEFAULT_SETTINGS), "");
    root.querySelector<HTMLInputElement>("#f-url")!.value = "http://example.com";
    await d.save();
    expect(d.isOpen).toBe(true);
    expect(root.querySelector('[data-err="terminalUrl"]')!.textContent).toContain("https://");
    expect(root.querySelector(".field.invalid")).not.toBeNull();
  });

  it("rejects an invalid chip locally and caps at six", () => {
    const d = new SettingsDialog(
      root,
      fakeBridge(async (s) => s),
      vi.fn(),
    );
    d.open(structuredClone(DEFAULT_SETTINGS), "");
    const input = root.querySelector<HTMLInputElement>(".chip-input")!;
    input.value = "b.t.c";
    click('[data-act="add-symbol"]');
    expect(root.querySelector('[data-err="ticker.symbols"]')!.textContent).toContain("not a symbol");
    for (const s of ["xrp", "doge", "ada"]) {
      input.value = s;
      click('[data-act="add-symbol"]');
    }
    expect(root.querySelectorAll(".chip").length).toBe(6);
    expect(input.disabled).toBe(true);
    input.disabled = false;
    input.value = "";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace" }));
    expect(root.querySelectorAll(".chip").length).toBe(5);
  });
});
