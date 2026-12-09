import { describe, expect, it } from "vitest";
import { retryProgress, statusView } from "../src/connection-view";

describe("statusView", () => {
  it("shows the spinner overlay only before the first load", () => {
    expect(statusView({ kind: "checking" }, 0, 0, false)).toMatchObject({ overlay: "checking", showTerminal: false });
    expect(statusView({ kind: "checking" }, 0, 0, true)).toMatchObject({ overlay: "none", showTerminal: true });
  });
  it("online shows latency", () => {
    const v = statusView({ kind: "online", latencyMs: 84 }, 0, 0, true);
    expect(v).toMatchObject({ tone: "ok", label: "Online · 84 ms", overlay: "none" });
  });
  it("unstable keeps the terminal visible", () => {
    const v = statusView({ kind: "unstable", error: "timed out" }, 0, 0, true);
    expect(v.showTerminal).toBe(true);
    expect(v.detail).toContain("timed out");
  });
  it("offline counts down to the next attempt", () => {
    const s = { kind: "offline" as const, attempt: 3, retryInMs: 8000, error: "connection refused" };
    const v = statusView(s, 1000, 9000, true);
    expect(v).toMatchObject({ tone: "down", overlay: "offline", showTerminal: false, label: "Offline · 8 s" });
    expect(v.detail).toBe("Connection refused. Attempt 3; next try in 8 s.");
    expect(statusView(s, 9500, 9000, true).label).toBe("Offline · retrying");
  });
  it("retry progress runs from 0 to 1", () => {
    const s = { kind: "offline" as const, attempt: 1, retryInMs: 4000, error: "x" };
    expect(retryProgress(s, 0, 4000)).toBe(0);
    expect(retryProgress(s, 2000, 4000)).toBe(0.5);
    expect(retryProgress(s, 5000, 4000)).toBe(1);
    expect(retryProgress({ kind: "online", latencyMs: 1 }, 0, 0)).toBe(1);
  });
});
