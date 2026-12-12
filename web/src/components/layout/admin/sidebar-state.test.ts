// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SIDEBAR_COOKIE,
  parseSidebarCookie,
  sidebarCookieString,
  writeSidebarCookie,
} from "./sidebar-state";

afterEach(() => vi.restoreAllMocks());

describe("parseSidebarCookie (TC-585)", () => {
  it("chỉ đúng chuỗi 'collapsed' mới thu gọn", () => {
    expect(parseSidebarCookie("collapsed")).toBe(true);
    for (const value of [
      undefined,
      null,
      "",
      "Collapsed",
      "collapsed;x",
      " collapsed",
      "expanded",
      "<script>alert(1)</script>",
      "1",
    ]) {
      expect(parseSidebarCookie(value)).toBe(false);
    }
  });
});

describe("sidebarCookieString", () => {
  it("thu gọn: Path=/admin, SameSite=Lax, 1 năm, không HttpOnly", () => {
    const text = sidebarCookieString(true, false);
    expect(text).toBe(`${SIDEBAR_COOKIE}=collapsed; Path=/admin; SameSite=Lax; Max-Age=31536000`);
    expect(text).not.toContain("HttpOnly");
  });
  it("https thêm Secure; mở rộng thì xoá cookie (Max-Age=0)", () => {
    expect(sidebarCookieString(true, true)).toContain("; Secure");
    expect(sidebarCookieString(false, false)).toContain("Max-Age=0");
  });
});

describe("writeSidebarCookie (TC-589)", () => {
  it("ghi vào document.cookie", () => {
    const spy = vi.spyOn(document, "cookie", "set");
    writeSidebarCookie(true);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("sfc-sidebar=collapsed"));
  });
  it("document.cookie ném lỗi: không ném ra ngoài", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => writeSidebarCookie(true)).not.toThrow();
  });
});
