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

// admin-calendar-dnd TC-132 (AC-05.1): lịch sử dời / hoàn tác, trộn theo thời gian.

const spot = (courtName: string, day: string, price: string) => ({
  courtName,
  startAt: `2026-12-${day}T11:00:00.000Z`, // 18:00 VN
  endAt: `2026-12-${day}T12:30:00.000Z`,
  totalPrice: price,
});

const MOVE = {
  id: 1,
  kind: "MOVE" as const,
  at: "2026-12-07T03:05:00.000Z", // 10:05 VN 07/12
  actor: { name: "Nguyễn Văn Quản" },
  from: spot("Sân 1", "09", "300000"),
  to: spot("Sân 2", "10", "330000"),
};

describe("TC-132 dòng lịch sử dời đơn", () => {
  it("dời: giờ, người, sân và ngày cũ → mới, giá cũ → mới", () => {
    expect(historyLines(detail({ moves: [MOVE] }))[1]).toBe(
      "Dời lúc 10:05 07/12/2026 bởi Quản lý Nguyễn Văn Quản: Sân 1 · 09/12 18:00 – 19:30 → Sân 2 · 10/12 18:00 – 19:30 · 300.000 ₫ → 330.000 ₫",
    );
  });

  it("hoàn tác: 'Hoàn tác dời lúc …'; giá bằng nhau chỉ ghi một lần; không tên → 'Quản lý'", () => {
    const undo = {
      ...MOVE,
      id: 2,
      kind: "UNDO" as const,
      at: "2026-12-07T03:05:10.000Z",
      actor: null,
      from: spot("Sân 2", "10", "300000"),
      to: spot("Sân 1", "09", "300000"),
    };
    expect(historyLines(detail({ moves: [undo] }))[1]).toBe(
      "Hoàn tác dời lúc 10:05 07/12/2026 bởi Quản lý: Sân 2 · 10/12 18:00 – 19:30 → Sân 1 · 09/12 18:00 – 19:30 · 300.000 ₫",
    );
  });

  it("trộn đúng thứ tự thời gian với đặt, check-in, huỷ", () => {
    const lines = historyLines(
      detail({
        moves: [MOVE],
        checkedInAt: "2026-12-09T10:52:00.000Z",
        checkedInBy: { name: "Trần Thị B" },
      }),
    );
    expect(lines.map((l) => l.split(" lúc ")[0])).toEqual(["Đặt", "Dời", "Nhận sân"]);
  });

  it("giờ VN dù máy chạy TZ=UTC / America/New_York", () => {
    const original = process.env.TZ;
    try {
      for (const tz of ["UTC", "America/New_York"]) {
        process.env.TZ = tz;
        expect(historyLines(detail({ moves: [MOVE] }))[1]).toContain("lúc 10:05 07/12/2026");
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });

  it("đơn chưa dời: không có dòng dời", () => {
    expect(historyLines(detail({ moves: [] }))).toHaveLength(1);
  });
});
