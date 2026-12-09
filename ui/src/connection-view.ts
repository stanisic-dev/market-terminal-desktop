import type { ConnectionState } from "./types";
import { formatCountdown } from "./format";

export type Tone = "ok" | "warn" | "down" | "busy";

export interface StatusView {
  tone: Tone;
  icon: "check" | "wave" | "plug" | "spinner";
  label: string;
  /** Longer text for the offline card. */
  detail: string;
  /** Whether the terminal frame should be visible. */
  showTerminal: boolean;
  /** Whether the full-window overlay should be visible. */
  overlay: "none" | "checking" | "offline";
}

/**
 * Map the Rust connection state to what the shell shows.
 * `retryAt` is the wall-clock time the next probe is due (for the countdown), `now` is "now".
 * `everLoaded` says whether the frame has shown the terminal before: a re-check after a URL change
 * or "Retry now" keeps the old page visible instead of flashing the spinner.
 */
export function statusView(state: ConnectionState, now: number, retryAt: number, everLoaded: boolean): StatusView {
  switch (state.kind) {
    case "checking":
      return {
        tone: "busy",
        icon: "spinner",
        label: "Connecting…",
        detail: "Checking that the terminal answers.",
        showTerminal: everLoaded,
        overlay: everLoaded ? "none" : "checking",
      };
    case "online":
      return {
        tone: "ok",
        icon: "check",
        label: `Online · ${state.latencyMs} ms`,
        detail: "",
        showTerminal: true,
        overlay: "none",
      };
    case "unstable":
      return {
        tone: "warn",
        icon: "wave",
        label: "Unstable",
        detail: `Last check failed (${state.error}). Checking again in a few seconds.`,
        showTerminal: true,
        overlay: "none",
      };
    case "offline": {
      const left = Math.max(0, retryAt - now);
      return {
        tone: "down",
        icon: "plug",
        label: left > 0 ? `Offline · ${formatCountdown(left)}` : "Offline · retrying",
        detail: `${capitalise(state.error)}. Attempt ${state.attempt}; ${
          left > 0 ? `next try in ${formatCountdown(left)}` : "trying now"
        }.`,
        showTerminal: false,
        overlay: "offline",
      };
    }
  }
}

/** Fraction of the wait that has passed, for the countdown bar (0 → 1). */
export function retryProgress(state: ConnectionState, now: number, retryAt: number): number {
  if (state.kind !== "offline" || state.retryInMs <= 0) return 1;
  const left = Math.max(0, retryAt - now);
  return Math.min(1, Math.max(0, 1 - left / state.retryInMs));
}

function capitalise(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}
