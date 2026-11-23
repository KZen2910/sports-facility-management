import { afterAll, describe, expect, it } from "vitest";
import { booking } from "./fixtures";
import {
  blockRows,
  bookingAriaLabel,
  buildSlots,
  checkInState,
  initialScrollTarget,
  isOutsideOpening,
  nowOffsetMinutes,
  pickVenue,
  staffHref,
  summaryText,
  vnMinuteOfDay,
} from "./schedule";
import type { StaffVenue } from "./types";

// staff-schedule TC-080..TC-083 (design 4.2, 4.5): hàm thuần của lưới, cửa sổ check-in, chọn cụm, chữ.

const ORIGINAL_TZ = process.env.TZ;
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe.each(["UTC", "America/New_York", "Asia/Ho_Chi_Minh"])("TC-080 lưới (TZ=%s)", (tz) => {
  it("buildSlots: 06:00–23:00 → 34 ô, cuối 22:30; tới 24:00 → 36 ô; 05:00–23:30", () => {
    process.env.TZ = tz;
    const a = buildSlots("06:00", "23:00");
    expect(a).toHaveLength(34);
    expect(a[0]).toBe("06:00");
    expect(a.at(-1)).toBe("22:30");
    const b = buildSlots("06:00", "24:00");
    expect(b).toHaveLength(36);
    expect(b.at(-1)).toBe("23:30");
    const c = buildSlots("05:00", "23:30");
    expect(c[0]).toBe("05:00");
    expect(c.at(-1)).toBe("23:00");
    expect(buildSlots("06:00", "06:00")).toEqual([]);
  });

  it("blockRows: 18:00–19:30 → dòng 25 span 3; 23:00–24:00 → span 2; 06:00 → dòng đầu", () => {
    process.env.TZ = tz;
    expect(blockRows({ startTime: "18:00", endTime: "19:30" }, "06:00")).toEqual({
      row: 25,
      span: 3,
    });
    expect(blockRows({ startTime: "23:00", endTime: "24:00" }, "06:00")).toEqual({
      row: 35,
      span: 2,
    });
    expect(blockRows({ startTime: "06:00", endTime: "07:00" }, "06:00")).toEqual({
      row: 1,
      span: 2,
    });
  });

  it("vnMinuteOfDay theo giờ VN ở mọi TZ máy", () => {
    process.env.TZ = tz;
    expect(vnMinuteOfDay(Date.parse("2026-11-19T10:45:00.000Z"))).toBe(1065);
    expect(vnMinuteOfDay(Date.parse("2026-11-19T17:00:00.000Z"))).toBe(0);
  });
});

describe("ô ngoài giờ mở cửa, vạch giờ hiện tại, chỗ cuộn (Q9, Q-QA-03)", () => {
  it("isOutsideOpening: trước giờ mở / từ giờ đóng trở đi", () => {
    expect(isOutsideOpening("05:30", "06:00", "22:00")).toBe(true);
    expect(isOutsideOpening("06:00", "06:00", "22:00")).toBe(false);
    expect(isOutsideOpening("21:30", "06:00", "22:00")).toBe(false);
    expect(isOutsideOpening("22:00", "06:00", "22:00")).toBe(true);
    expect(isOutsideOpening("23:30", "06:00", "24:00")).toBe(false);
  });

  const at = (vn: string) => Date.parse(`2026-11-19T${vn}:00.000+07:00`);

  it("trong lưới → số phút từ đầu lưới; ngoài lưới → null (không vẽ)", () => {
    expect(nowOffsetMinutes("06:00", "22:00", at("17:45"))).toBe(705);
    expect(nowOffsetMinutes("06:00", "22:00", at("06:00"))).toBe(0);
    expect(nowOffsetMinutes("06:00", "22:00", at("05:30"))).toBeNull();
    expect(nowOffsetMinutes("06:00", "22:00", at("22:00"))).toBeNull();
    expect(nowOffsetMinutes("06:00", "22:00", at("23:15"))).toBeNull();
    expect(nowOffsetMinutes("06:00", "22:00", null)).toBeNull();
  });

  it("cuộn lần đầu: giờ hiện tại / ô đầu (trước giờ mở) / ô cuối (sau giờ đóng)", () => {
    expect(initialScrollTarget("06:00", "22:00", at("17:45"))).toEqual({ minutes: 705 });
    expect(initialScrollTarget("06:00", "22:00", at("05:30"))).toBe("start");
    expect(initialScrollTarget("06:00", "22:00", at("23:15"))).toBe("end");
    expect(initialScrollTarget("06:00", "22:00", null)).toBe("start");
  });
});

describe("TC-081 checkInState – biên mili giây (giống classifyCheckInFailure của API)", () => {
  const b = booking();
  const opensAt = Date.parse(b.checkIn.opensAt);
  const closesAt = Date.parse(b.checkIn.closesAt);

  it("CONFIRMED: opensAt − 1 → TOO_EARLY; opensAt → OPEN; closesAt − 1 → OPEN; closesAt → ENDED", () => {
    expect(checkInState(b, opensAt - 1)).toBe("TOO_EARLY");
    expect(checkInState(b, opensAt)).toBe("OPEN");
    expect(checkInState(b, closesAt - 1)).toBe("OPEN");
    expect(checkInState(b, closesAt)).toBe("ENDED");
  });

  it("PENDING trong cửa sổ → PENDING; CHECKED_IN → CHECKED_IN (không nút); CANCELLED", () => {
    expect(checkInState(booking({ status: "PENDING" }), opensAt)).toBe("PENDING");
    expect(checkInState(booking({ status: "CHECKED_IN" }), opensAt)).toBe("CHECKED_IN");
    expect(checkInState(booking({ status: "CANCELLED" }), opensAt)).toBe("CANCELLED");
  });
});

describe("TC-082 pickVenue", () => {
  const v = (slug: string): StaffVenue => ({ id: slug.length, slug, name: slug, isActive: true });
  const list = [v("a"), v("b"), v("c")];

  it("param hợp lệ → đúng cụm; không có / rỗng → cụm đầu", () => {
    expect(pickVenue(list, "b")).toEqual({ venue: list[1], denied: false });
    expect(pickVenue(list, undefined)).toEqual({ venue: list[0], denied: false });
    expect(pickVenue(list, null)).toEqual({ venue: list[0], denied: false });
    expect(pickVenue(list, "")).toEqual({ venue: list[0], denied: false });
    expect(pickVenue(list, [])).toEqual({ venue: list[0], denied: false });
  });

  it("không thuộc danh sách → cụm đầu + cờ không được phân công", () => {
    expect(pickVenue(list, "khong-co")).toEqual({ venue: list[0], denied: true });
  });

  it("nhiều giá trị → lấy giá trị đầu, không ném lỗi", () => {
    expect(pickVenue(list, ["c", "a"])).toEqual({ venue: list[2], denied: false });
    expect(pickVenue(list, ["x", "a"])).toEqual({ venue: list[0], denied: true });
  });

  it("danh sách rỗng → null (chưa được gán)", () => {
    expect(pickVenue([], "a")).toEqual({ venue: null, denied: false });
    expect(pickVenue([], undefined)).toEqual({ venue: null, denied: false });
  });

  it("staffHref mã hoá slug", () => {
    expect(staffHref("clb-pickleball-sao-mai")).toBe("/staff?venue=clb-pickleball-sao-mai");
    expect(staffHref("a&b")).toBe("/staff?venue=a%26b");
  });
});

describe("TC-083 bookingAriaLabel, summaryText", () => {
  it("aria-label đủ sân, giờ, tên, trạng thái, định kỳ", () => {
    expect(bookingAriaLabel("Sân 1", booking())).toBe(
      "Sân 1, 18:00 – 19:30, Nguyễn Văn An, đã xác nhận",
    );
    expect(bookingAriaLabel("Sân 1", booking({ recurring: { index: 3, weeks: 8 } }))).toBe(
      "Sân 1, 18:00 – 19:30, Nguyễn Văn An, đã xác nhận, định kỳ buổi 3 trên 8",
    );
    expect(bookingAriaLabel("Sân 1", booking({ status: "CHECKED_IN" }))).toBe(
      "Sân 1, 18:00 – 19:30, Nguyễn Văn An, đã nhận sân",
    );
    expect(bookingAriaLabel("Sân 1", booking({ status: "PENDING" }))).toBe(
      "Sân 1, 18:00 – 19:30, Nguyễn Văn An, chờ xác nhận",
    );
  });

  it('summaryText: "12 đơn · Đã nhận sân 5/12"; 0 đơn → null (Q-QA-02)', () => {
    expect(summaryText({ total: 12, checkedIn: 5 })).toBe("12 đơn · Đã nhận sân 5/12");
    expect(summaryText({ total: 0, checkedIn: 0 })).toBeNull();
  });
});
