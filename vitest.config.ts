import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["ui/test/**/*.test.ts"],
    environment: "happy-dom",
    coverage: {
      provider: "v8",
      include: ["ui/src/**/*.ts"],
      // Entry points wire the DOM to the bridge; they are covered by the Playwright suite.
      exclude: ["ui/src/shell.ts", "ui/src/ticker.ts"],
      reporter: ["text-summary", "lcov"],
      thresholds: { lines: 80, functions: 80, branches: 70 },
    },
  },
});
