/** Toasts and an accessible modal. No native alert/confirm/prompt anywhere in the app. */
import { icon } from "./icons";

export function toast(text: string, tone: "ok" | "warn" | "info" = "ok", ms = 3200): void {
  let host = document.getElementById("toasts");
  if (!host) {
    host = document.createElement("div");
    host.id = "toasts";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    document.body.append(host);
  }
  const el = document.createElement("div");
  el.className = `toast toast-${tone}`;
  el.innerHTML = `${icon(tone === "ok" ? "check" : tone === "warn" ? "alert" : "info")}<span></span>`;
  el.querySelector("span")!.textContent = text;
  host.append(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 250);
  }, ms);
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open a dialog element with focus trap, Esc and backdrop close. Returns a close function. */
export function openModal(dialog: HTMLElement, onClose: () => void): () => void {
  const previous = document.activeElement as HTMLElement | null;
  dialog.hidden = false;
  dialog.classList.add("open");
  const panel = dialog.querySelector<HTMLElement>(".modal")!;
  const focusables = () => [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.offsetParent !== null);
  requestAnimationFrame(() => focusables()[0]?.focus());
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      const list = focusables();
      if (!list.length) return;
      const first = list[0]!;
      const last = list[list.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  const onBackdrop = (e: MouseEvent) => {
    if (e.target === dialog) close();
  };
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    dialog.classList.remove("open");
    dialog.hidden = true;
    document.removeEventListener("keydown", onKey, true);
    dialog.removeEventListener("mousedown", onBackdrop);
    previous?.focus?.();
    onClose();
  }
  document.addEventListener("keydown", onKey, true);
  dialog.addEventListener("mousedown", onBackdrop);
  return close;
}
