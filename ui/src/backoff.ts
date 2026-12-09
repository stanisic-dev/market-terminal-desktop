/**
 * Exponential backoff with ±20 % jitter: 1 s, 2 s, 4 s … capped at 60 s.
 * Same curve as `mtd_core::Backoff::default()`; used by the ticker feed and the browser preview.
 */
export function nextDelayMs(attempt: number, unit: number, baseMs = 1000, maxMs = 60_000, jitter = 0.2): number {
  const a = Math.max(0, Math.min(64, Math.floor(attempt)));
  const raw = Math.min(maxMs, baseMs * 2 ** a);
  const u = Number.isFinite(unit) ? Math.min(1, Math.max(0, unit)) : 0.5;
  return Math.round(raw + raw * jitter * (u * 2 - 1));
}
