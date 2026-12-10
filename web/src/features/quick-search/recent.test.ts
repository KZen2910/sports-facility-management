// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RECENT_MAX,
  isInternalHref,
  clearAllRecent,
  pushRecent,
  readRecent,
  recentKey,
  type RecentItem,
} from "./recent";

// ux-power TC-178, TC-179, TC-180 (BR-07, BR-10): "Gần đây" tối đa 5, tách theo người dùng, không PII,
// xoá khi đăng xuất, localStorage lỗi thì im lặng.

const item = (n: number): RecentItem => ({
  type: "booking",
  id: String(n),
  label: `Đơn #${String(n).padStart(6, "0")}`,
  href: `/admin/bookings?bookingId=${n}`,
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("recent", () => {
  it("giữ 5 mục mới nhất, mới nhất đứng đầu", () => {
    for (let n = 1; n <= 6; n += 1) pushRecent(1, item(n));
    const list = readRecent(1);
    expect(list).toHaveLength(RECENT_MAX);
    expect(list.map((r) => r.id)).toEqual(["6", "5", "4", "3", "2"]);
  });

  it("mục trùng (cùng loại + mã) được đưa lên đầu, không nhân đôi", () => {
    pushRecent(1, item(1));
    pushRecent(1, item(2));
    pushRecent(1, item(1));
    expect(readRecent(1).map((r) => r.id)).toEqual(["1", "2"]);
  });

  it("tách theo người dùng", () => {
    pushRecent(1, item(1));
    pushRecent(2, item(2));
    expect(readRecent(1).map((r) => r.id)).toEqual(["1"]);
    expect(readRecent(2).map((r) => r.id)).toEqual(["2"]);
    expect(recentKey(7)).toBe("sfm:quick-search:recent:7");
  });

  it("đăng xuất xoá hết của mọi người dùng, giữ khoá khác", () => {
    pushRecent(1, item(1));
    pushRecent(2, item(2));
    localStorage.setItem("sfc-theme", "dark");
    clearAllRecent();
    expect(readRecent(1)).toEqual([]);
    expect(readRecent(2)).toEqual([]);
    expect(localStorage.getItem("sfc-theme")).toBe("dark");
  });

  it("localStorage ném lỗi: không ném ra ngoài", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(readRecent(1)).toEqual([]);
    expect(() => pushRecent(1, item(1))).not.toThrow();
    expect(() => clearAllRecent()).not.toThrow();
  });

  it("dữ liệu hỏng / bị sửa tay bị bỏ: JSON sai, href ngoài trang, loại lạ", () => {
    localStorage.setItem(recentKey(1), "{không phải json");
    expect(readRecent(1)).toEqual([]);
    localStorage.setItem(
      recentKey(1),
      JSON.stringify([
        item(1),
        { ...item(2), href: "//evil.example" },
        { ...item(3), href: "https://evil.example" },
        { ...item(4), type: "lạ" },
        { type: "booking", id: 5 },
      ]),
    );
    expect(readRecent(1).map((r) => r.id)).toEqual(["1"]);
  });

  it("TC-179: chỉ lưu loại, mã, nhãn, đường dẫn; không có tên, SĐT, email", () => {
    pushRecent(1, item(123));
    const raw = localStorage.getItem(recentKey(1)) ?? "";
    expect(JSON.parse(raw)).toEqual([
      { type: "booking", id: "123", label: "Đơn #000123", href: "/admin/bookings?bookingId=123" },
    ]);
    expect(raw).not.toMatch(/@|0\d{9}/);
  });

  it("T-1: isInternalHref chặn tab / xuống dòng / %09 / // / javascript:", () => {
    for (const bad of [
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      "/%09/evil.com",
      "/%0A/evil.com",
      "/%5Cevil.com",
      "/%2F/evil.com",
      "//evil.com",
      "/\\evil.com",
      "javascript:alert(1)",
      "https://evil.com",
      "/a b",
      "",
    ]) {
      expect(isInternalHref(bad), JSON.stringify(bad)).toBe(false);
    }
    for (const good of [
      "/admin",
      "/admin/bookings?bookingId=1",
      "/staff?venue=sao-mai&bookingId=2",
      "/admin/venues?tab=sports",
    ]) {
      expect(isInternalHref(good), good).toBe(true);
    }
  });

  it("T-1: mục lưu sẵn có href kiểu '/\\t/evil.com' bị bỏ khi đọc", () => {
    localStorage.setItem(
      recentKey(1),
      JSON.stringify([
        item(1),
        { ...item(2), href: "/\t/evil.com" },
        { ...item(3), href: "/%09/x" },
      ]),
    );
    expect(readRecent(1).map((r) => r.id)).toEqual(["1"]);
  });
});
