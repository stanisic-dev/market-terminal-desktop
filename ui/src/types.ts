/** Mirrors `mtd_core::Settings` (camelCase on the wire). */
export type Theme = "system" | "dark" | "light";
export type Venue = "binance" | "bybit";

export interface TickerSettings {
  enabled: boolean;
  alwaysOnTop: boolean;
  venue: Venue;
  symbols: string[];
}

export interface Settings {
  terminalUrl: string;
  closeToTray: boolean;
  startHidden: boolean;
  theme: Theme;
  healthIntervalSecs: number;
  ticker: TickerSettings;
}

export interface Repair {
  field: string;
  message: string;
}

export interface FieldError {
  field: string;
  message: string;
}

/** Mirrors `mtd_core::ConnectionState`. */
export type ConnectionState =
  | { kind: "checking" }
  | { kind: "online"; latencyMs: number }
  | { kind: "unstable"; error: string }
  | { kind: "offline"; attempt: number; retryInMs: number; error: string };

export interface LoadedSettings {
  settings: Settings;
  repairs: Repair[];
}

export interface AppInfo {
  version: string;
  tauri: string;
  platform: string;
}

export const DEFAULT_SETTINGS: Settings = {
  terminalUrl: "https://stanisic-dev.github.io/market-terminal/",
  closeToTray: true,
  startHidden: false,
  theme: "system",
  healthIntervalSecs: 30,
  ticker: {
    enabled: false,
    alwaysOnTop: true,
    venue: "binance",
    symbols: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "HYPEUSDT"],
  },
};
