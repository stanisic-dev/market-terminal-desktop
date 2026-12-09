/**
 * Public price streams for the mini ticker. No key, read-only, one socket per window.
 *
 * Binance USD-M: combined stream of `<sym>@miniTicker` (24 h open/close every second).
 * Bybit linear: `tickers.<SYM>` — a snapshot followed by deltas that only carry changed fields,
 * so the parser merges into the previous quote.
 */
export interface Quote {
  symbol: string;
  last: number;
  /** 24 h change in percent. */
  changePct: number;
  ts: number;
}

// USD-M market streams moved to /market; the legacy /stream path still accepts the socket but stays silent.
export const BINANCE_WS = "wss://fstream.binance.com/market/stream";
export const BYBIT_WS = "wss://stream.bybit.com/v5/public/linear";

export function binanceUrl(symbols: string[]): string {
  const streams = symbols.map((s) => `${s.toLowerCase()}@miniTicker`).join("/");
  return `${BINANCE_WS}?streams=${streams}`;
}

export function bybitSubscribe(symbols: string[]): string {
  return JSON.stringify({ op: "subscribe", args: symbols.map((s) => `tickers.${s}`) });
}

const num = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);

/** Parse one Binance combined-stream message. */
export function parseBinance(raw: string): Quote | null {
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  const d = (msg as { data?: Record<string, unknown> })?.data;
  if (!d || d.e !== "24hrMiniTicker" || typeof d.s !== "string") return null;
  const last = num(d.c);
  const open = num(d.o);
  if (!Number.isFinite(last) || !Number.isFinite(open) || open <= 0) return null;
  return { symbol: d.s, last, changePct: ((last - open) / open) * 100, ts: num(d.E) || Date.now() };
}

/** Parse one Bybit message, merging deltas into `prev` (keyed by symbol). */
export function parseBybit(raw: string, prev: ReadonlyMap<string, Quote>): Quote | null {
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  const m = msg as { topic?: string; type?: string; ts?: number; data?: Record<string, unknown> };
  if (!m.topic?.startsWith("tickers.") || !m.data) return null;
  const symbol = m.topic.slice("tickers.".length);
  const before = prev.get(symbol);
  const lastRaw = num(m.data.lastPrice);
  const pctRaw = num(m.data.price24hPcnt);
  const last = Number.isFinite(lastRaw) ? lastRaw : before?.last;
  const changePct = Number.isFinite(pctRaw) ? pctRaw * 100 : before?.changePct;
  if (last === undefined || changePct === undefined) return null;
  return { symbol, last, changePct, ts: m.ts ?? Date.now() };
}

/** Keep the last `n` prices per symbol for the sparkline, at most one point per `stepMs`. */
export class History {
  private readonly points = new Map<string, { t: number; p: number }[]>();
  constructor(
    private readonly n = 90,
    private readonly stepMs = 2000,
  ) {}
  push(q: Quote): void {
    const arr = this.points.get(q.symbol) ?? [];
    const lastPoint = arr[arr.length - 1];
    if (lastPoint && q.ts - lastPoint.t < this.stepMs) lastPoint.p = q.last;
    else arr.push({ t: q.ts, p: q.last });
    if (arr.length > this.n) arr.splice(0, arr.length - this.n);
    this.points.set(q.symbol, arr);
  }
  get(symbol: string): number[] {
    return (this.points.get(symbol) ?? []).map((x) => x.p);
  }
}

/** SVG path for a sparkline inside a `w × h` box. */
export function sparkPath(values: number[], w: number, h: number): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = w / (values.length - 1);
  return values
    .map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${(h - 1 - ((v - min) / span) * (h - 2)).toFixed(1)}`)
    .join(" ");
}
