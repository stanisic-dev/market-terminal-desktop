import { describe, expect, it } from "vitest";
import { binanceUrl, bybitSubscribe, History, parseBinance, parseBybit, sparkPath, type Quote } from "../src/feeds";

describe("binance", () => {
  it("builds a combined stream URL", () => {
    expect(binanceUrl(["BTCUSDT", "ETHUSDT"])).toBe(
      "wss://fstream.binance.com/market/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker",
    );
  });
  it("parses miniTicker and computes 24 h change", () => {
    const raw = JSON.stringify({
      stream: "btcusdt@miniTicker",
      data: { e: "24hrMiniTicker", E: 1700000000000, s: "BTCUSDT", c: "101000.0", o: "100000.0" },
    });
    expect(parseBinance(raw)).toEqual({ symbol: "BTCUSDT", last: 101000, changePct: 1, ts: 1700000000000 });
  });
  it("ignores other messages and junk", () => {
    expect(parseBinance("{")).toBeNull();
    expect(parseBinance(JSON.stringify({ result: null, id: 1 }))).toBeNull();
    expect(parseBinance(JSON.stringify({ data: { e: "24hrMiniTicker", s: "X", c: "1", o: "0" } }))).toBeNull();
  });
});

describe("bybit", () => {
  it("subscribes to ticker topics", () => {
    expect(JSON.parse(bybitSubscribe(["BTCUSDT"]))).toEqual({ op: "subscribe", args: ["tickers.BTCUSDT"] });
  });
  it("merges deltas into the snapshot", () => {
    const prev = new Map<string, Quote>();
    const snap = parseBybit(
      JSON.stringify({
        topic: "tickers.ETHUSDT",
        type: "snapshot",
        ts: 1,
        data: { symbol: "ETHUSDT", lastPrice: "3400.5", price24hPcnt: "0.0125" },
      }),
      prev,
    )!;
    expect(snap).toEqual({ symbol: "ETHUSDT", last: 3400.5, changePct: 1.25, ts: 1 });
    prev.set(snap.symbol, snap);
    const delta = parseBybit(
      JSON.stringify({
        topic: "tickers.ETHUSDT",
        type: "delta",
        ts: 2,
        data: { symbol: "ETHUSDT", lastPrice: "3401" },
      }),
      prev,
    );
    expect(delta).toEqual({ symbol: "ETHUSDT", last: 3401, changePct: 1.25, ts: 2 });
  });
  it("needs a snapshot before a partial delta", () => {
    const d = JSON.stringify({ topic: "tickers.SOLUSDT", ts: 1, data: { bid1Price: "1" } });
    expect(parseBybit(d, new Map())).toBeNull();
    expect(parseBybit(JSON.stringify({ op: "pong" }), new Map())).toBeNull();
    expect(parseBybit("nope", new Map())).toBeNull();
  });
});

describe("history and sparkline", () => {
  it("keeps one point per step and caps length", () => {
    const h = new History(3, 1000);
    for (let i = 0; i < 10; i++) h.push({ symbol: "A", last: i, changePct: 0, ts: i * 600 });
    expect(h.get("A").length).toBe(3);
    expect(h.get("A")[2]).toBe(9);
    expect(h.get("missing")).toEqual([]);
  });
  it("draws a path that spans the box", () => {
    expect(sparkPath([1], 10, 10)).toBe("");
    const d = sparkPath([1, 2, 3], 10, 10);
    expect(d.startsWith("M0.0,9.0")).toBe(true);
    expect(d.endsWith("L10.0,1.0")).toBe(true);
    expect(sparkPath([5, 5], 10, 10)).toBe("M0.0,9.0 L10.0,9.0");
  });
});
