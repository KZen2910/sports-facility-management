import { describe, expect, it } from "vitest";
import { autoScrollTarget, bookingHref, cellAccessibleName, hasNoAvailable } from "./grid";
import type { Cell } from "./types";

const cells = (...statuses: Cell["status"][]): Cell[] =>
  statuses.map((status, i) => ({ start: `${String(6 + i).padStart(2, "0")}:00`, status }));

// TC-162 (Q-QA-04): đích tự cuộn bảng desktop
describe("autoScrollTarget", () => {
  it("giữa ngày → cột của ô đầu tiên không phải Đã qua", () => {
    expect(autoScrollTarget(cells("PAST", "PAST", "BOOKED", "AVAILABLE"))).toEqual({ index: 2 });
  });

  it("trước giờ mở cửa (không ô nào Đã qua) → đầu bảng", () => {
    expect(autoScrollTarget(cells("AVAILABLE", "BOOKED"))).toBe("start");
  });

  it("sau giờ đóng cửa (mọi ô Đã qua) → cuối bảng", () => {
    expect(autoScrollTarget(cells("PAST", "PAST"))).toBe("end");
  });

  it("không có ô → đầu bảng", () => {
    expect(autoScrollTarget([])).toBe("start");
  });
});

// TC-164
describe("ô giờ", () => {
  it("tên đọc bắt đầu bằng chữ hiển thị, 4 trạng thái (WCAG 2.5.3)", () => {
    const [a, b, c, d] = cells("AVAILABLE", "BOOKED", "UNAVAILABLE", "PAST");
    // Lưới mobile: ô ghi giờ + trạng thái
    expect(cellAccessibleName("Sân 1", a, true)).toBe("06:00 Trống, Sân 1");
    expect(cellAccessibleName("Sân 1", b, true)).toBe("07:00 Đã đặt, Sân 1");
    expect(cellAccessibleName("Sân 1", c, true)).toBe("08:00 Nghỉ, không nhận đặt, Sân 1");
    expect(cellAccessibleName("Sân 1", d, true)).toBe("09:00 Đã qua, Sân 1");
    // Bảng desktop: ô chỉ ghi trạng thái, giờ đọc sau tên sân
    expect(cellAccessibleName("Sân 1", a, false)).toBe("Trống, Sân 1, 06:00");
    expect(cellAccessibleName("Sân 1", c, false)).toBe("Nghỉ, không nhận đặt, Sân 1, 08:00");
  });

  it("link đặt sân giữ giờ HH:mm nguyên văn", () => {
    expect(bookingHref(5, "2026-11-12", "18:00")).toBe(
      "/booking/new?courtId=5&date=2026-11-12&start=18:00",
    );
  });

  it("hasNoAvailable", () => {
    expect(
      hasNoAvailable([{ cells: cells("PAST", "BOOKED") }, { cells: cells("UNAVAILABLE") }]),
    ).toBe(true);
    expect(hasNoAvailable([{ cells: cells("PAST") }, { cells: cells("AVAILABLE") }])).toBe(false);
  });
});
