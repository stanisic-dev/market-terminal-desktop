import { describe, expect, it } from "vitest";
import { nextDelayMs } from "../src/backoff";

describe("nextDelayMs", () => {
  it("doubles from 1 s and caps at 60 s without jitter", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((a) => nextDelayMs(a, 0.5))).toEqual([
      1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000,
    ]);
  });
  it("keeps jitter within ±20 %", () => {
    for (let a = 0; a < 10; a++) {
      const mid = nextDelayMs(a, 0.5);
      expect(nextDelayMs(a, 0)).toBeCloseTo(mid * 0.8, 0);
      expect(nextDelayMs(a, 1)).toBeCloseTo(mid * 1.2, 0);
    }
  });
  it("treats junk input safely", () => {
    expect(nextDelayMs(-3, NaN)).toBe(1000);
    expect(nextDelayMs(1e9, 2)).toBe(72000);
  });
});
