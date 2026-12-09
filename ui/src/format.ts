/** Display helpers shared by the shell and the ticker. */

/** Price with decimals that suit its size: 97 412.5, 3 401.21, 0.004512. */
export function formatPrice(p: number): string {
  if (!Number.isFinite(p)) return "—";
  const abs = Math.abs(p);
  const decimals = abs >= 1000 ? 1 : abs >= 100 ? 2 : abs >= 1 ? 3 : abs >= 0.01 ? 5 : 7;
  return p.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Signed percentage, e.g. +1.24 % / −0.50 %. */
export function formatPct(p: number): string {
  if (!Number.isFinite(p)) return "—";
  const sign = p > 0 ? "+" : p < 0 ? "−" : "";
  return `${sign}${Math.abs(p).toFixed(2)} %`;
}

/** BTCUSDT → BTC */
export function baseOf(symbol: string): string {
  return symbol.endsWith("USDT") ? symbol.slice(0, -4) : symbol;
}

/** Seconds countdown: "now", "1 s", "45 s", "1 min 5 s". */
export function formatCountdown(ms: number): string {
  if (!(ms > 0)) return "now";
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** Host of a URL for the address chip, without "www.". */
export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return (u.host + (u.pathname === "/" ? "" : u.pathname.replace(/\/$/, ""))).replace(/^www\./, "");
  } catch {
    return url;
  }
}
