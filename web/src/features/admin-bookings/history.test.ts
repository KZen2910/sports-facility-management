import { describe, expect, it } from "vitest";
import { detail } from "./fixtures";
import { historyLines } from "./history";

// admin-bookings TC-103 (AC-02.1, BR-08). Giờ VN ở mọi TZ: chạy thêm `TZ=America/New_York`.

const CANCELLED_AT = "2026-11-28T02:00:00.000Z"; // 09:00 VN 28/11

describe("TC-103 historyLines", () => {
  it("đơn mới đặt", () => {
    expect(historyLines(detail())).toEqual(["Đặt lúc 10:15 20/11/2026"]);
  });

  it("đã check-in có / không tên", () => {
    const at = "2026-11-28T10:52:00.000Z";
    expect(historyLines(detail({ checkedInAt: at, checkedInBy: { name: "Trần Thị B" } }))[1]).toBe(
      "Nhận sân lúc 17:52 28/11/2026 bởi Trần Thị B",
    );
    expect(historyLines(detail({ checkedInAt: at, checkedInBy: null }))[1]).toBe(
      "Nhận sân lúc 17:52 28/11/2026",
    );
  });

  it("huỷ bởi khách", () => {
    expect(historyLines(detail({ cancelledAt: CANCELLED_AT, cancelledBy: "CUSTOMER" }))[1]).toBe(
      "Huỷ lúc 09:00 28/11/2026 bởi Khách",
    );
  });

  it("huỷ bởi Quản lý: có tên + lý do; không tên có lý do; không tên không lý do", () => {
    const base = { cancelledAt: CANCELLED_AT, cancelledBy: "ADMIN" as const };
    expect(
      historyLines(
        detail({
          ...base,
          cancelledByUser: { name: "Nguyễn Văn Quản" },
          cancelReason: "Sân 1 hỏng lưới",
        }),
      )[1],
    ).toBe("Huỷ lúc 09:00 28/11/2026 bởi Quản lý Nguyễn Văn Quản – Lý do: Sân 1 hỏng lưới");
    expect(historyLines(detail({ ...base, cancelReason: "Sân 1 hỏng lưới" }))[1]).toBe(
      "Huỷ lúc 09:00 28/11/2026 bởi Quản lý – Lý do: Sân 1 hỏng lưới",
    );
    expect(historyLines(detail(base))[1]).toBe("Huỷ lúc 09:00 28/11/2026 bởi Quản lý");
  });
});
