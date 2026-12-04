// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HINT_SESSION_KEY,
  TOURS_STORAGE_KEY,
  canRemember,
  clearHintedThisSession,
  hintEligible,
  hintedThisSession,
  isHintPathAllowed,
  markHintedThisSession,
  parseHintOwner,
  shouldScheduleHint,
} from "./hint-policy";

const OWNER = "u:3";
const raw = (entry: object) => JSON.stringify({ v: 1, owners: { [OWNER]: entry } });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("hintEligible (AC-02.1, AC-02.3, AC-02.4)", () => {
  it("chưa có dữ liệu → được gợi ý", () => {
    expect(hintEligible(null, OWNER)).toBe(true);
  });

  it("dữ liệu hỏng → coi như chưa có", () => {
    expect(hintEligible("{hỏng", OWNER)).toBe(true);
    expect(hintEligible(JSON.stringify({ v: 9, owners: {} }), OWNER)).toBe(true);
  });

  it("đã gợi ý 1 lần vẫn được; đủ 2 lần thì thôi", () => {
    expect(hintEligible(raw({ t: {}, hints: 1, noHint: false }), OWNER)).toBe(true);
    expect(hintEligible(raw({ t: {}, hints: 2, noHint: false }), OWNER)).toBe(false);
  });

  it("'Không hiện lại' → không bao giờ", () => {
    expect(hintEligible(raw({ t: {}, hints: 0, noHint: true }), OWNER)).toBe(false);
  });

  it("đã mở bất kỳ bài nào (đang dở hoặc đã xem) → tắt gợi ý", () => {
    expect(hintEligible(raw({ t: { "book-once": { s: "doing", ver: 1 } }, hints: 0 }), OWNER)).toBe(
      false,
    );
  });

  it("chủ khác không ảnh hưởng", () => {
    expect(hintEligible(raw({ t: {}, hints: 2, noHint: true }), "u:99")).toBe(true);
    expect(parseHintOwner(raw({ t: {}, hints: 2 }), "u:99")).toBeNull();
  });
});

describe("trang cho phép gợi ý (Q8)", () => {
  it.each(["/staff/scan", "/staff/scan/", "/offline", "/booking/new"])("chặn %s", (path) => {
    expect(isHintPathAllowed(path)).toBe(false);
  });
  it.each(["/", "/venues", "/venues/abc", "/staff", "/admin", "/account/bookings"])(
    "cho phép %s",
    (path) => expect(isHintPathAllowed(path)).toBe(true),
  );
  it("không có đường dẫn → không", () => {
    expect(isHintPathAllowed(null)).toBe(false);
  });
});

describe("bộ nhớ trình duyệt lỗi → không gợi ý (BR-05)", () => {
  it("canRemember: ghi được → true; ném lỗi / null → false", () => {
    expect(canRemember(localStorage)).toBe(true);
    expect(canRemember(null)).toBe(false);
    expect(
      canRemember({
        setItem: () => {
          throw new Error("quota");
        },
        removeItem: () => undefined,
      }),
    ).toBe(false);
  });

  it("localStorage ném lỗi → shouldScheduleHint false", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(shouldScheduleHint({ pathname: "/", owner: OWNER })).toBe(false);
  });

  it("sessionStorage ném lỗi → không gợi ý (tránh gợi ý mỗi trang)", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage) {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(hintedThisSession(OWNER)).toBe(true);
    expect(shouldScheduleHint({ pathname: "/", owner: OWNER })).toBe(false);
  });
});

describe("shouldScheduleHint + gợi ý theo phiên", () => {
  it("điều kiện thoả: gợi ý", () => {
    expect(shouldScheduleHint({ pathname: "/", owner: OWNER })).toBe(true);
  });

  it("đã gợi ý trong phiên → không (tải lại / chuyển trang không hiện lần 2)", () => {
    markHintedThisSession(OWNER);
    expect(sessionStorage.getItem(HINT_SESSION_KEY)).toBe(OWNER);
    expect(shouldScheduleHint({ pathname: "/venues", owner: OWNER })).toBe(false);
  });

  it("đăng xuất xoá cờ phiên: đăng nhập lại được gợi ý (tối đa 2 lần)", () => {
    markHintedThisSession(OWNER);
    clearHintedThisSession();
    expect(shouldScheduleHint({ pathname: "/", owner: OWNER })).toBe(true);
  });

  it("trang chặn / đã đủ 2 lần / noHint → không", () => {
    expect(shouldScheduleHint({ pathname: "/booking/new", owner: OWNER })).toBe(false);
    localStorage.setItem(TOURS_STORAGE_KEY, raw({ t: {}, hints: 2, noHint: false }));
    expect(shouldScheduleHint({ pathname: "/", owner: OWNER })).toBe(false);
  });
});
