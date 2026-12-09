import { describe, expect, it } from "vitest";
import { applyTheme, nextTheme, resolveTheme } from "../src/theme";
import { ICON_NAMES, icon, iconSprite } from "../src/icons";

describe("theme", () => {
  it("resolves system against the OS preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });
  it("cycles system → dark → light", () => {
    expect(nextTheme("system")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("system");
  });
  it("writes the resolved theme on <html>", () => {
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.themePref).toBe("light");
  });
});

describe("icons", () => {
  it("every icon is in the sprite", () => {
    const sprite = iconSprite();
    for (const n of ICON_NAMES) expect(sprite).toContain(`id="i-${n}"`);
    expect(icon("gear")).toContain('href="#i-gear"');
  });
});
