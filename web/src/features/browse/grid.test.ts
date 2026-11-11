import { describe, expect, it } from "vitest";
import { autoScrollTarget, bookingHref, cellAriaLabel, hasNoAvailable } from "./grid";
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
  it("aria-label theo 4 trạng thái", () => {
    const [a, b, c, d] = cells("AVAILABLE", "BOOKED", "UNAVAILABLE", "PAST");
    expect(cellAriaLabel("Sân 1", a)).toBe("Sân 1, 06:00, còn trống");
    expect(cellAriaLabel("Sân 1", b)).toBe("Sân 1, 07:00, đã có người đặt");
    expect(cellAriaLabel("Sân 1", c)).toBe("Sân 1, 08:00, không nhận đặt");
    expect(cellAriaLabel("Sân 1", d)).toBe("Sân 1, 09:00, đã qua");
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
