import { afterEach, describe, expect, it, vi } from "vitest";
import { openModal, toast } from "../src/ui";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("toast", () => {
  it("adds a live-region toast and removes it later", () => {
    vi.useFakeTimers();
    toast("Saved", "ok", 1000);
    const host = document.getElementById("toasts")!;
    expect(host.getAttribute("aria-live")).toBe("polite");
    expect(host.textContent).toContain("Saved");
    vi.advanceTimersByTime(1300);
    expect(host.children.length).toBe(0);
  });
});

describe("openModal", () => {
  it("closes on Escape and on the backdrop, once", () => {
    document.body.innerHTML = `<div id="d" hidden><div class="modal"><button>a</button></div></div>`;
    const d = document.getElementById("d")!;
    const onClose = vi.fn();
    openModal(d, onClose);
    expect(d.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(d.hidden).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    const close = openModal(d, onClose);
    d.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    close();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
