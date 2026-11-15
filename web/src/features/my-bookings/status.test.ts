import { describe, expect, it } from "vitest";
import { BOOKING_STATUS } from "./status";

// my-account TC-112 (BR-04, Q17): 4 trạng thái có nhãn tiếng Việt, mỗi trạng thái icon + màu khác nhau.
describe("BOOKING_STATUS", () => {
  it("nhãn tiếng Việt", () => {
    expect(BOOKING_STATUS.PENDING.label).toBe("Chờ xác nhận");
    expect(BOOKING_STATUS.CONFIRMED.label).toBe("Đã xác nhận");
    expect(BOOKING_STATUS.CHECKED_IN.label).toBe("Đã nhận sân");
    expect(BOOKING_STATUS.CANCELLED.label).toBe("Đã huỷ");
  });

  it("icon và màu khác nhau giữa các trạng thái", () => {
    const metas = Object.values(BOOKING_STATUS);
    expect(new Set(metas.map((m) => m.icon)).size).toBe(4);
    expect(new Set(metas.map((m) => m.className)).size).toBe(4);
  });
});
