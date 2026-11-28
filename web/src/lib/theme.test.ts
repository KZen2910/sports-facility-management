import { describe, expect, it } from "vitest";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY, parseThemePreference, resolveTheme } from "./theme";

describe("parseThemePreference", () => {
  it("nhận ba giá trị hợp lệ", () => {
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("system")).toBe("system");
  });

  it("giá trị lạ, rỗng, null → theo hệ thống", () => {
    for (const value of ["", "DARK", "blue", null, undefined, 1]) {
      expect(parseThemePreference(value)).toBe("system");
    }
  });
});

describe("resolveTheme", () => {
  it("Sáng / Tối bỏ qua cài đặt hệ thống", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("Theo hệ thống lấy theo prefers-color-scheme", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

/** Chạy script chống nháy với window / document / localStorage giả. */
function runInitScript(stored: string | null | "throw", systemDark: boolean) {
  const classes = new Set<string>();
  const style: { colorScheme: string } = { colorScheme: "" };
  const documentElement = {
    classList: {
      toggle: (name: string, force: boolean) => (force ? classes.add(name) : classes.delete(name)),
    },
    style,
  };
  const localStorage = {
    getItem: (key: string) => {
      if (stored === "throw") throw new Error("blocked");
      return key === THEME_STORAGE_KEY ? stored : null;
    },
  };
  const window = { matchMedia: () => ({ matches: systemDark }) };
  new Function("localStorage", "window", "document", THEME_INIT_SCRIPT)(localStorage, window, {
    documentElement,
  });
  return { dark: classes.has("dark"), colorScheme: style.colorScheme };
}

describe("THEME_INIT_SCRIPT", () => {
  it("giống resolveTheme với mọi lựa chọn đã lưu", () => {
    for (const stored of ["light", "dark", "system", null, "rác"] as const) {
      for (const systemDark of [true, false]) {
        const expected = resolveTheme(parseThemePreference(stored), systemDark);
        expect(runInitScript(stored, systemDark)).toEqual({
          dark: expected === "dark",
          colorScheme: expected,
        });
      }
    }
  });

  it("localStorage ném lỗi → theo hệ thống, không ném lỗi ra ngoài", () => {
    expect(runInitScript("throw", true).dark).toBe(true);
    expect(runInitScript("throw", false).dark).toBe(false);
  });
});
