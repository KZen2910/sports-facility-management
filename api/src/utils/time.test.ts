import { describe, expect, it } from "vitest";
import { diffMinutes, hhmmToMinutes, overlaps, toVietnamParts } from "./time";

const at = (iso: string) => new Date(iso);

describe("overlaps", () => {
  const start = at("2026-11-10T11:00:00Z"); // 18:00 giờ VN
  const end = at("2026-11-10T12:00:00Z"); // 19:00 giờ VN

  it("trùng khi hai khoảng giao nhau", () => {
    expect(overlaps(start, end, at("2026-11-10T11:30:00Z"), at("2026-11-10T12:30:00Z"))).toBe(true);
  });

  it("trùng khi một khoảng nằm trọn trong khoảng kia", () => {
    expect(overlaps(start, end, at("2026-11-10T11:15:00Z"), at("2026-11-10T11:45:00Z"))).toBe(true);
  });

  it("không trùng khi chỉ chạm mép", () => {
    expect(overlaps(start, end, end, at("2026-11-10T13:00:00Z"))).toBe(false);
    expect(overlaps(start, end, at("2026-11-10T10:00:00Z"), start)).toBe(false);
  });

  it("không trùng khi tách rời", () => {
    expect(overlaps(start, end, at("2026-11-10T14:00:00Z"), at("2026-11-10T15:00:00Z"))).toBe(
      false,
    );
  });
});

describe("toVietnamParts", () => {
  it("cộng 7 giờ và có thể sang ngày hôm sau", () => {
    // 20:00 UTC thứ Ba = 03:00 sáng thứ Tư giờ VN
    expect(toVietnamParts(at("2026-11-10T20:00:00Z"))).toEqual({ dayOfWeek: 3, minuteOfDay: 180 });
  });
});

describe("hhmmToMinutes", () => {
  it("đổi HH:mm sang phút", () => {
    expect(hhmmToMinutes("17:30")).toBe(1050);
  });

  it("báo lỗi khi sai định dạng", () => {
    expect(() => hhmmToMinutes("25:00")).toThrow();
  });
});

describe("diffMinutes", () => {
  it("tính số phút giữa hai thời điểm", () => {
    expect(diffMinutes(at("2026-11-10T11:00:00Z"), at("2026-11-10T12:30:00Z"))).toBe(90);
  });
});
