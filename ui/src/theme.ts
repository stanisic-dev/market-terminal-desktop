import type { Theme } from "./types";

/** Resolve "system" against the OS preference. */
export function resolveTheme(theme: Theme, prefersDark: boolean): "dark" | "light" {
  return theme === "system" ? (prefersDark ? "dark" : "light") : theme;
}

export function applyTheme(theme: Theme): void {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
  document.documentElement.dataset.theme = resolveTheme(theme, dark);
  document.documentElement.dataset.themePref = theme;
}

/** system → dark → light → system */
export function nextTheme(t: Theme): Theme {
  return t === "system" ? "dark" : t === "dark" ? "light" : "system";
}
