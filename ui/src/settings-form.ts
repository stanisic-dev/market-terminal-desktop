/** The settings dialog. Rust validates on save; errors come back per field and are shown inline. */
import { SettingsRejected, type Bridge } from "./ipc";
import { icon } from "./icons";
import type { FieldError, Settings, Theme, Venue } from "./types";
import { openModal, toast } from "./ui";

export const MAX_SYMBOLS = 6;

/** Client-side normalisation for the chip input; the server repeats it authoritatively. */
export function normalizeSymbol(raw: string): string | null {
  let s = raw
    .trim()
    .replace(/[/\-_ ]/g, "")
    .toUpperCase();
  if (s.endsWith("PERP")) s = s.slice(0, -4);
  if (!/^[A-Z0-9]+$/.test(s)) return null;
  if (!s.endsWith("USDT")) s += "USDT";
  const base = s.slice(0, -4);
  return base.length >= 2 && base.length <= 16 ? s : null;
}

export function renderSettingsForm(): string {
  const seg = (name: string, opts: [string, string, string][]) =>
    `<div class="seg" role="radiogroup" data-name="${name}">${opts
      .map(
        ([v, label, ic]) =>
          `<button type="button" role="radio" aria-checked="false" data-value="${v}">${icon(ic)}<span>${label}</span></button>`,
      )
      .join("")}</div>`;
  const toggle = (name: string, label: string, hint: string, ic: string) =>
    `<label class="row toggle-row">${icon(ic, "ico row-ico")}<span class="row-text"><span class="row-label">${label}</span><span class="hint">${hint}</span></span>
      <button type="button" class="switch" role="switch" aria-checked="false" data-name="${name}" aria-label="${label}"><span></span></button></label>`;
  return `
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <header class="modal-head">${icon("gear", "ico head-ico")}<h2 id="settings-title">Settings</h2>
      <button type="button" class="icon-btn" data-act="close" aria-label="Close settings">${icon("close")}</button></header>
    <form class="modal-body" novalidate>
      <section><h3>${icon("link")}Terminal</h3>
        <label class="field" for="f-url"><span class="row-label">Terminal URL</span>
          <input id="f-url" name="terminalUrl" type="text" inputmode="url" autocomplete="off" spellcheck="false" />
          <span class="hint">https:// address of a market-terminal build. http:// works for localhost.</span>
          <span class="err" data-err="terminalUrl"></span></label>
        <label class="field" for="f-health"><span class="row-label">Health check while online</span>
          <span class="num"><input id="f-health" name="healthIntervalSecs" type="number" min="10" max="600" step="5" /><span>seconds</span></span>
          <span class="err" data-err="healthIntervalSecs"></span></label>
      </section>
      <section><h3>${icon("tray")}Window</h3>
        ${toggle("closeToTray", "Close to tray", "The × button hides the window; quit from the tray menu.", "tray")}
        ${toggle("startHidden", "Start hidden", "Open only the tray icon (and the ticker) at launch.", "eye")}
      </section>
      <section><h3>${icon("palette")}Appearance</h3>
        ${seg("theme", [
          ["system", "System", "monitor"],
          ["dark", "Dark", "moon"],
          ["light", "Light", "sun"],
        ])}
      </section>
      <section><h3>${icon("ticker")}Mini ticker</h3>
        ${toggle("ticker.enabled", "Show mini ticker", "A small price window fed by a public exchange stream.", "ticker")}
        ${toggle("ticker.alwaysOnTop", "Always on top", "Keep the ticker above other windows.", "pin")}
        <div class="field"><span class="row-label">Price source</span>
          ${seg("ticker.venue", [
            ["binance", "Binance USD-M", "wave"],
            ["bybit", "Bybit linear", "wave"],
          ])}</div>
        <div class="field"><span class="row-label" id="sym-label">Symbols <span class="hint" data-count></span></span>
          <div class="chips" aria-labelledby="sym-label"><span class="chip-list"></span>
            <input class="chip-input" type="text" placeholder="Add, e.g. XRP" aria-label="Add symbol" autocomplete="off" spellcheck="false" />
            <button type="button" class="icon-btn sm" data-act="add-symbol" aria-label="Add this symbol">${icon("plus")}</button></div>
          <span class="err" data-err="ticker.symbols"></span></div>
      </section>
      <p class="about" data-about></p>
    </form>
    <footer class="modal-foot">
      <button type="button" class="btn ghost" data-act="close">Cancel</button>
      <button type="button" class="btn primary" data-act="save">${icon("save")}<span>Save</span></button>
    </footer>
  </div>`;
}

export class SettingsDialog {
  private draft!: Settings;
  private close?: () => void;

  constructor(
    private readonly root: HTMLElement,
    private readonly bridge: Bridge,
    private readonly onSaved: (s: Settings) => void,
  ) {
    root.innerHTML = renderSettingsForm();
    root.addEventListener("click", (e) => this.onClick(e));
    root.querySelector<HTMLInputElement>(".chip-input")!.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        this.addSymbol();
      } else if (e.key === "Backspace" && !(e.target as HTMLInputElement).value && this.draft.ticker.symbols.length) {
        this.draft.ticker.symbols.pop();
        this.renderChips();
      }
    });
    root.querySelector("form")!.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.save();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(current: Settings, about: string): void {
    this.draft = structuredClone(current);
    this.fill();
    this.root.querySelector<HTMLElement>("[data-about]")!.textContent = about;
    this.showErrors([]);
    this.close = openModal(this.root, () => (this.close = undefined));
  }

  private fill(): void {
    const r = this.root;
    r.querySelector<HTMLInputElement>("#f-url")!.value = this.draft.terminalUrl;
    r.querySelector<HTMLInputElement>("#f-health")!.value = String(this.draft.healthIntervalSecs);
    this.setSwitch("closeToTray", this.draft.closeToTray);
    this.setSwitch("startHidden", this.draft.startHidden);
    this.setSwitch("ticker.enabled", this.draft.ticker.enabled);
    this.setSwitch("ticker.alwaysOnTop", this.draft.ticker.alwaysOnTop);
    this.setSeg("theme", this.draft.theme);
    this.setSeg("ticker.venue", this.draft.ticker.venue);
    this.renderChips();
  }

  private setSwitch(name: string, on: boolean): void {
    this.root.querySelector(`.switch[data-name="${name}"]`)!.setAttribute("aria-checked", String(on));
  }

  private setSeg(name: string, value: string): void {
    this.root.querySelectorAll(`.seg[data-name="${name}"] [role=radio]`).forEach((b) => {
      b.setAttribute("aria-checked", String((b as HTMLElement).dataset.value === value));
    });
  }

  private renderChips(): void {
    const list = this.root.querySelector(".chip-list")!;
    list.innerHTML = "";
    for (const s of this.draft.ticker.symbols) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.innerHTML = `<span></span><button type="button" class="chip-x" aria-label="Remove ${s}">${icon("close")}</button>`;
      chip.querySelector("span")!.textContent = s.replace(/USDT$/, "");
      chip.querySelector("button")!.dataset.symbol = s;
      list.append(chip);
    }
    const n = this.draft.ticker.symbols.length;
    this.root.querySelector("[data-count]")!.textContent = `${n} / ${MAX_SYMBOLS}`;
    this.root.querySelector<HTMLInputElement>(".chip-input")!.disabled = n >= MAX_SYMBOLS;
  }

  private addSymbol(): void {
    const input = this.root.querySelector<HTMLInputElement>(".chip-input")!;
    const raw = input.value;
    if (!raw.trim()) return;
    const s = normalizeSymbol(raw);
    if (!s) {
      this.showErrors([{ field: "ticker.symbols", message: `“${raw.trim()}” is not a symbol` }]);
      return;
    }
    if (!this.draft.ticker.symbols.includes(s) && this.draft.ticker.symbols.length < MAX_SYMBOLS) {
      this.draft.ticker.symbols.push(s);
    }
    input.value = "";
    this.showErrors([]);
    this.renderChips();
  }

  private onClick(e: Event): void {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>("[data-act]")?.dataset.act;
    if (act === "close") return this.close?.();
    if (act === "save") return void this.save();
    if (act === "add-symbol") return this.addSymbol();
    const chipX = t.closest<HTMLElement>(".chip-x");
    if (chipX) {
      this.draft.ticker.symbols = this.draft.ticker.symbols.filter((s) => s !== chipX.dataset.symbol);
      return this.renderChips();
    }
    const sw = t.closest<HTMLElement>(".switch") ?? t.closest(".toggle-row")?.querySelector<HTMLElement>(".switch");
    if (sw) {
      e.preventDefault();
      const name = sw.dataset.name!;
      const on = sw.getAttribute("aria-checked") !== "true";
      sw.setAttribute("aria-checked", String(on));
      if (name === "closeToTray") this.draft.closeToTray = on;
      if (name === "startHidden") this.draft.startHidden = on;
      if (name === "ticker.enabled") this.draft.ticker.enabled = on;
      if (name === "ticker.alwaysOnTop") this.draft.ticker.alwaysOnTop = on;
      return;
    }
    const radio = t.closest<HTMLElement>("[role=radio]");
    if (radio) {
      const name = radio.closest<HTMLElement>(".seg")!.dataset.name!;
      const value = radio.dataset.value!;
      this.setSeg(name, value);
      if (name === "theme") this.draft.theme = value as Theme;
      if (name === "ticker.venue") this.draft.ticker.venue = value as Venue;
    }
  }

  private showErrors(errors: FieldError[]): void {
    this.root.querySelectorAll<HTMLElement>("[data-err]").forEach((el) => {
      const err = errors.find((e) => e.field === el.dataset.err);
      el.textContent = err ? err.message : "";
      el.closest(".field")?.classList.toggle("invalid", !!err);
    });
  }

  async save(): Promise<void> {
    const r = this.root;
    this.draft.terminalUrl = r.querySelector<HTMLInputElement>("#f-url")!.value;
    this.draft.healthIntervalSecs = Number(r.querySelector<HTMLInputElement>("#f-health")!.value);
    const pending = r.querySelector<HTMLInputElement>(".chip-input")!.value;
    if (pending.trim()) this.addSymbol();
    try {
      const saved = await this.bridge.saveSettings(this.draft);
      this.close?.();
      this.onSaved(saved);
      toast("Settings saved");
    } catch (e) {
      if (e instanceof SettingsRejected) {
        this.showErrors(e.errors);
        r.querySelector<HTMLElement>(".invalid input")?.focus();
      } else {
        toast(`Could not save: ${String(e)}`, "warn");
      }
    }
  }
}
