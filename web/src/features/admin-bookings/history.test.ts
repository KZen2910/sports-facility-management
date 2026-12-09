import { describe, expect, it } from "vitest";
import { detail } from "./fixtures";
import { historyLines } from "./history";
import type { StatusEventItem } from "./types";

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

// ux-power TC-103, TC-107 (BR-16, BR-20): `statusEvents` trộn với `moves`, giờ VN ở mọi TZ máy.

const event = (
  id: number,
  kind: StatusEventItem["kind"],
  at: string,
  overrides: Partial<StatusEventItem> = {},
): StatusEventItem => ({
  id,
  kind,
  at,
  actor: { name: "Nguyễn Văn Quản", role: "ADMIN" },
  fromStatus: "CONFIRMED",
  toStatus: "CANCELLED",
  reason: null,
  ...overrides,
});

describe("TC-103 lịch sử trạng thái trộn với lịch sử dời", () => {
  const CANCEL = event(1, "CANCEL", "2026-12-09T03:05:00.000Z", { reason: "Sân 1 hỏng lưới" });
  const UNCANCEL = event(2, "UNCANCEL", "2026-12-09T03:05:10.000Z", {
    fromStatus: "CANCELLED",
    toStatus: "CONFIRMED",
  });

  it("huỷ rồi hoàn tác huỷ: đủ hai dòng, có người, giờ, lý do", () => {
    expect(historyLines(detail({ statusEvents: [CANCEL, UNCANCEL] }))).toEqual([
      "Đặt lúc 10:15 20/11/2026",
      "Huỷ lúc 10:05 09/12/2026 bởi Quản lý Nguyễn Văn Quản – Lý do: Sân 1 hỏng lưới",
      "Hoàn tác huỷ lúc 10:05 09/12/2026 bởi Quản lý Nguyễn Văn Quản",
    ]);
  });

  it("khách huỷ → 'bởi Khách'; check-in và hoàn tác check-in của Nhân viên", () => {
    const lines = historyLines(
      detail({
        statusEvents: [
          event(3, "CHECK_IN", "2026-11-28T10:52:00.000Z", {
            actor: { name: "Trần Thị B", role: "STAFF" },
            fromStatus: "CONFIRMED",
            toStatus: "CHECKED_IN",
          }),
          event(4, "UNDO_CHECK_IN", "2026-11-28T10:52:20.000Z", {
            actor: { name: "Trần Thị B", role: "STAFF" },
            fromStatus: "CHECKED_IN",
            toStatus: "CONFIRMED",
          }),
          event(5, "CANCEL", "2026-11-28T11:00:00.000Z", {
            actor: { name: "An", role: "CUSTOMER" },
          }),
        ],
      }),
    );
    expect(lines.slice(1)).toEqual([
      "Nhận sân lúc 17:52 28/11/2026 bởi Nhân viên Trần Thị B",
      "Hoàn tác check-in lúc 17:52 28/11/2026 bởi Nhân viên Trần Thị B",
      "Huỷ lúc 18:00 28/11/2026 bởi Khách",
    ]);
  });

  it("không lặp: đã có sự kiện CANCEL / CHECK_IN thì bỏ dòng suy ra từ cột của đơn", () => {
    const lines = historyLines(
      detail({
        cancelledAt: "2026-12-09T03:05:00.000Z",
        cancelledBy: "ADMIN",
        cancelReason: "Sân 1 hỏng lưới",
        statusEvents: [CANCEL],
      }),
    );
    expect(lines.filter((l) => l.startsWith("Huỷ lúc"))).toHaveLength(1);
  });

  it("đơn cũ chưa có sự kiện (huỷ trước bước 23): vẫn hiện dòng huỷ từ cột của đơn", () => {
    expect(
      historyLines(
        detail({
          cancelledAt: "2026-11-28T02:00:00.000Z",
          cancelledBy: "CUSTOMER",
          statusEvents: [],
        }),
      )[1],
    ).toBe("Huỷ lúc 09:00 28/11/2026 bởi Khách");
  });

  it("trộn với lịch sử dời theo thời gian; cùng thời điểm thì theo id", () => {
    const move = {
      id: 1,
      kind: "MOVE" as const,
      at: "2026-12-09T03:00:00.000Z", // 10:00 VN, trước huỷ
      actor: { name: "An" },
      from: {
        courtName: "Sân 1",
        startAt: "2026-12-10T11:00:00.000Z",
        endAt: "2026-12-10T12:30:00.000Z",
        totalPrice: "300000",
      },
      to: {
        courtName: "Sân 2",
        startAt: "2026-12-10T11:00:00.000Z",
        endAt: "2026-12-10T12:30:00.000Z",
        totalPrice: "300000",
      },
    };
    const sameTime = "2026-12-09T03:05:00.000Z";
    const lines = historyLines(
      detail({
        moves: [move],
        // id đảo ngược so với thứ tự trong mảng: phải theo id
        statusEvents: [
          event(9, "UNCANCEL", sameTime, { fromStatus: "CANCELLED", toStatus: "CONFIRMED" }),
          event(8, "CANCEL", sameTime),
        ],
      }),
    );
    expect(lines[1]).toMatch(/^Dời lúc 10:00 09\/12\/2026/);
    expect(lines[2]).toMatch(/^Huỷ lúc 10:05/);
    expect(lines[3]).toMatch(/^Hoàn tác huỷ lúc 10:05/);
  });

  it("T-3: tài khoản đã xoá (tên null) → gọi theo vai trò, không đoán 'Quản lý'", () => {
    const lines = historyLines(
      detail({
        statusEvents: [
          event(1, "CANCEL", "2026-12-09T03:05:00.000Z", {
            actor: { name: null, role: "CUSTOMER" },
          }),
          event(2, "CHECK_IN", "2026-12-09T03:06:00.000Z", {
            actor: { name: null, role: "STAFF" },
          }),
          event(3, "UNDO_CHECK_IN", "2026-12-09T03:06:20.000Z", {
            actor: { name: null, role: "ADMIN" },
          }),
        ],
      }),
    );
    expect(lines.slice(1)).toEqual([
      "Huỷ lúc 10:05 09/12/2026 bởi khách hàng",
      "Nhận sân lúc 10:06 09/12/2026 bởi nhân viên",
      "Hoàn tác check-in lúc 10:06 09/12/2026 bởi quản lý",
    ]);
  });

  it("dữ liệu cũ actor = null vẫn hiển thị an toàn: bỏ vế 'bởi', không đoán vai trò", () => {
    const lines = historyLines(
      detail({
        statusEvents: [
          event(1, "CANCEL", "2026-12-09T03:05:00.000Z", { actor: null }),
          event(2, "CHECK_IN", "2026-12-09T03:06:00.000Z", { actor: null }),
        ],
      }),
    );
    expect(lines[1]).toBe("Huỷ lúc 10:05 09/12/2026");
    expect(lines[2]).toBe("Nhận sân lúc 10:06 09/12/2026");
    expect(lines.join(" | ")).not.toMatch(/null|undefined/);
  });
});

describe("TC-107 giờ lịch sử theo Asia/Ho_Chi_Minh, không theo múi giờ trình duyệt", () => {
  it("TZ máy = America/New_York vẫn ra 10:05 09/12/2026", () => {
    const before = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      const lines = historyLines(
        detail({ statusEvents: [event(1, "CANCEL", "2026-12-09T03:05:00.000Z")] }),
      );
      expect(lines[1]).toBe("Huỷ lúc 10:05 09/12/2026 bởi Quản lý Nguyễn Văn Quản");
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});
