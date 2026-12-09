import { describe, expect, it } from "vitest";
import { baseOf, formatCountdown, formatPct, formatPrice, hostOf } from "../src/format";

describe("format", () => {
  it("prices with size-dependent decimals", () => {
    expect(formatPrice(97412.53)).toBe("97,412.5");
    expect(formatPrice(3401.214)).toBe("3,401.2");
    expect(formatPrice(187.456)).toBe("187.46");
    expect(formatPrice(2.34567)).toBe("2.346");
    expect(formatPrice(0.0451234)).toBe("0.04512");
    expect(formatPrice(0.000012345)).toBe("0.0000123");
    expect(formatPrice(NaN)).toBe("—");
  });
  it("signed percentages with a real minus sign", () => {
    expect(formatPct(1.234)).toBe("+1.23 %");
    expect(formatPct(-0.5)).toBe("−0.50 %");
    expect(formatPct(0)).toBe("0.00 %");
    expect(formatPct(Infinity)).toBe("—");
  });
  it("countdowns", () => {
    expect(formatCountdown(0)).toBe("now");
    expect(formatCountdown(400)).toBe("1 s");
    expect(formatCountdown(45_000)).toBe("45 s");
    expect(formatCountdown(60_000)).toBe("1 min");
    expect(formatCountdown(65_000)).toBe("1 min 5 s");
  });
  it("base symbols and hosts", () => {
    expect(baseOf("BTCUSDT")).toBe("BTC");
    expect(baseOf("XYZ")).toBe("XYZ");
    expect(hostOf("https://stanisic-dev.github.io/market-terminal/")).toBe("stanisic-dev.github.io/market-terminal");
    expect(hostOf("https://www.example.com/")).toBe("example.com");
    expect(hostOf("not a url")).toBe("not a url");
  });
});
