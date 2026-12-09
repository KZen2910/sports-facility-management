import { describe, expect, it } from "vitest";
import { detail, calendarResponse, item, listResponse } from "@/features/admin-bookings/fixtures";
import {
  booking as staffBooking,
  court as staffCourt,
  schedule,
} from "@/features/staff-schedule/fixtures";
import type { MyBooking, MyBookingsResponse } from "@/features/my-bookings/types";
import {
  applyPendingStatus,
  applyPendingToAdminList,
  applyPendingToCalendar,
  buildPendingRestores,
  applyPendingToDetail,
  applyPendingToMyBookings,
  applyPendingToOne,
  applyPendingToSchedule,
  buildPendingMap,
  pendingTarget,
} from "./pending";
import { toPendingEntry } from "./use-pending-status";

// ux-power TC-109..TC-112 (BR-11, AC-04.5): lớp phủ lạc quan là hàm thuần trên dữ liệu máy chủ.

const entry = (
  action: Parameters<typeof pendingTarget>[0]["action"],
  bookingId: number,
  submittedAt = 1,
  restoreStatus?: "PENDING" | "CONFIRMED",
) => ({ action, bookingId, submittedAt, restoreStatus });

describe("TC-109 applyPendingStatus", () => {
  const items = [
    { id: 1, status: "CONFIRMED" as const },
    { id: 2, status: "CONFIRMED" as const },
    { id: 3, status: "CANCELLED" as const },
  ];

  it("huỷ đang chờ → CANCELLED", () => {
    const out = applyPendingStatus(items, buildPendingMap([entry("cancel", 1)]));
    expect(out.map((i) => i.status)).toEqual(["CANCELLED", "CONFIRMED", "CANCELLED"]);
  });

  it("hoàn tác huỷ đang chờ → trạng thái trước khi huỷ (PENDING hoặc CONFIRMED)", () => {
    const pending = buildPendingMap([entry("cancel-undo", 3, 1, "PENDING")]);
    expect(applyPendingStatus(items, pending)[2].status).toBe("PENDING");
    expect(pendingTarget(entry("cancel-undo", 3))).toBe("CONFIRMED"); // thiếu → an toàn
  });

  it("check-in đang chờ → CHECKED_IN; hoàn tác check-in đang chờ → CONFIRMED", () => {
    expect(applyPendingStatus(items, buildPendingMap([entry("check-in", 2)]))[1].status).toBe(
      "CHECKED_IN",
    );
    const checked = [{ id: 9, status: "CHECKED_IN" as const }];
    expect(
      applyPendingStatus(checked, buildPendingMap([entry("check-in-undo", 9)]))[0].status,
    ).toBe("CONFIRMED");
  });

  it("nhiều đơn cùng lúc; đơn không có trong pending giữ nguyên (cùng tham chiếu)", () => {
    const pending = buildPendingMap([entry("cancel", 1), entry("check-in", 2)]);
    const out = applyPendingStatus(items, pending);
    expect(out.map((i) => i.status)).toEqual(["CANCELLED", "CHECKED_IN", "CANCELLED"]);
    expect(out[2]).toBe(items[2]);
  });

  it("không sửa mảng gốc, kể cả khi không có gì đang chờ", () => {
    const copy = JSON.parse(JSON.stringify(items));
    applyPendingStatus(items, buildPendingMap([entry("cancel", 1)]));
    expect(items).toEqual(copy);
    expect(applyPendingStatus(items, buildPendingMap([]))).toEqual(items);
  });

  it("cùng một đơn có 2 mutation chờ: cái gửi sau thắng", () => {
    const pending = buildPendingMap([
      entry("cancel-undo", 1, 20, "CONFIRMED"),
      entry("cancel", 1, 10),
    ]);
    expect(pending.get(1)).toBe("CONFIRMED");
  });
});

describe("TC-110 lỗi → lớp phủ biến mất", () => {
  it("bản đồ rỗng (mutation hết pending) trả đúng dữ liệu máy chủ, không cần snapshot", () => {
    const server = [{ id: 1, status: "CONFIRMED" as const }];
    const during = applyPendingStatus(server, buildPendingMap([entry("cancel", 1)]));
    expect(during[0].status).toBe("CANCELLED");
    const after = applyPendingStatus(server, buildPendingMap([]));
    expect(after).toEqual(server);
  });
});

describe("TC-111 dữ liệu làm mới đến lúc mutation còn chờ (AC-04.5)", () => {
  it("lớp phủ áp TRÊN dữ liệu mới của lần làm mới 60 giây", () => {
    const pending = buildPendingMap([entry("check-in", 101)]);
    const first = applyPendingToSchedule(schedule(), pending);
    expect(first.courts[0].bookings[0].status).toBe("CHECKED_IN");
    // Làm mới: máy chủ chưa có check-in, tóm tắt vẫn 0/1 → vẫn thấy "Đã nhận sân 1/1"
    const refreshed = schedule({ summary: { total: 1, checkedIn: 0 } });
    const again = applyPendingToSchedule(refreshed, pending);
    expect(again.courts[0].bookings[0].status).toBe("CHECKED_IN");
    expect(again.summary).toEqual({ total: 1, checkedIn: 1 });
  });
});

describe("TC-112 mọi chỗ đang hiện đơn đổi cùng lúc", () => {
  it("lịch nhân viên: x/y theo hiệu số, không âm; check-in rồi hoàn tác chờ → giảm", () => {
    const base = schedule({
      summary: { total: 2, checkedIn: 1 },
      courts: [
        staffCourt({
          bookings: [staffBooking({ id: 101 }), staffBooking({ id: 102, status: "CHECKED_IN" })],
        }),
      ],
    });
    const up = applyPendingToSchedule(base, buildPendingMap([entry("check-in", 101)]));
    expect(up.summary.checkedIn).toBe(2);
    const down = applyPendingToSchedule(base, buildPendingMap([entry("check-in-undo", 102)]));
    expect(down.summary.checkedIn).toBe(0);
    expect(down.courts[0].bookings[1].status).toBe("CONFIRMED");
    // Không có gì đổi → cùng tham chiếu (không render lại thừa)
    expect(applyPendingToSchedule(base, buildPendingMap([entry("cancel", 999)]))).toBe(base);
  });

  it("lịch tuần: đơn đang huỷ bị lọc khỏi lưới; tổng, Đã nhận sân, Tạm tính trừ theo", () => {
    const { data: calendar } = calendarResponse();
    const first = calendar.courts[0].bookings[0];
    const out = applyPendingToCalendar(calendar, buildPendingMap([entry("cancel", first.id)]));
    expect(out.courts[0].bookings.map((b) => b.id)).not.toContain(first.id);
    expect(out.summary.total).toBe(calendar.summary.total - 1);
    expect(BigInt(out.summary.totalAmount)).toBe(
      BigInt(calendar.summary.totalAmount) - BigInt(first.totalPrice),
    );
  });

  it("chi tiết: đơn đang huỷ mất nút Huỷ / Dời; applyPendingToOne giữ null", () => {
    const d = detail();
    const out = applyPendingToDetail(d, buildPendingMap([entry("cancel", d.id)]));
    expect(out).toMatchObject({ status: "CANCELLED", cancellable: false, movable: false });
    expect(applyPendingToDetail(d, buildPendingMap([]))).toBe(d);
    expect(applyPendingToOne(null, buildPendingMap([entry("cancel", 1)]))).toBeNull();
  });

  it("Đơn của tôi: thẻ rời tab Sắp tới ngay, tổng số giảm; hoàn tác rời tab Đã huỷ", () => {
    const card = (id: number, status: MyBooking["status"]): MyBooking =>
      ({ id, status }) as MyBooking;
    const response = (tab: MyBookingsResponse["meta"]["tab"], data: MyBooking[]) =>
      ({
        data,
        meta: { tab, page: 1, pageSize: 10, total: 7, totalPages: 1, serverTime: "x" },
      }) as MyBookingsResponse;

    const upcoming = applyPendingToMyBookings(
      response("upcoming", [card(1, "CONFIRMED"), card(2, "CONFIRMED")]),
      "upcoming",
      buildPendingMap([entry("cancel", 1)]),
    );
    expect(upcoming.data.map((b) => b.id)).toEqual([2]);
    expect(upcoming.meta.total).toBe(6);

    const cancelled = applyPendingToMyBookings(
      response("cancelled", [card(1, "CANCELLED"), card(2, "CANCELLED")]),
      "cancelled",
      buildPendingMap([entry("cancel-undo", 2, 1, "CONFIRMED")]),
    );
    expect(cancelled.data.map((b) => b.id)).toEqual([1]);
    expect(cancelled.meta.total).toBe(6);

    const past = response("past", [card(1, "CHECKED_IN")]);
    expect(applyPendingToMyBookings(past, "past", buildPendingMap([entry("cancel", 1)]))).toBe(
      past,
    );
  });
});

describe("TB-1 hoàn tác huỷ: chèn lại thẻ từ ảnh chụp", () => {
  const card = (id: number, startAt: string, status: MyBooking["status"] = "CONFIRMED") =>
    ({
      id,
      startAt,
      status,
      venue: { id: 1 },
      court: { id: 1 },
    }) as unknown as MyBooking;
  const response = (
    data: MyBooking[],
    meta: Partial<MyBookingsResponse["meta"]> = {},
  ): MyBookingsResponse => ({
    data,
    meta: {
      tab: "upcoming",
      page: 1,
      pageSize: 10,
      total: data.length,
      totalPages: 1,
      serverTime: "x",
      ...meta,
    },
  });
  const undo = (id: number, snapshot: unknown) => ({ ...entry("cancel-undo", id), snapshot });
  const pendingOf = (...entries: ReturnType<typeof undo>[]) => buildPendingMap(entries);
  const A = card(1, "2026-11-20T11:00:00.000Z");
  const C = card(3, "2026-11-22T11:00:00.000Z");
  const B = card(2, "2026-11-21T11:00:00.000Z", "CANCELLED");

  it("chèn đúng thứ tự giờ bắt đầu, tổng +1, trạng thái theo lớp phủ", () => {
    const out = applyPendingToMyBookings(
      response([A, C]),
      "upcoming",
      pendingOf(undo(2, B)),
      buildPendingRestores([undo(2, B)]),
    );
    expect(out.data.map((b) => b.id)).toEqual([1, 2, 3]);
    expect(out.data[1].status).toBe("CONFIRMED");
    expect(out.meta.total).toBe(3);
  });

  it("cùng giờ: mã đơn nhỏ đứng trước", () => {
    const same = card(5, A.startAt, "CANCELLED");
    const out = applyPendingToMyBookings(response([A, C]), "upcoming", pendingOf(undo(5, same)), [
      same,
    ]);
    expect(out.data.map((b) => b.id)).toEqual([1, 5, 3]);
  });

  it("thẻ đã có trong dữ liệu thì không chèn trùng, tổng không đổi", () => {
    const live = card(2, B.startAt);
    const out = applyPendingToMyBookings(
      response([A, live, C]),
      "upcoming",
      pendingOf(undo(2, B)),
      [B],
    );
    expect(out.data.map((b) => b.id)).toEqual([1, 2, 3]);
    expect(out.meta.total).toBe(3);
  });

  it("thẻ thuộc trang khác: chỉ cộng tổng, không chèn vào trang đang xem", () => {
    // Trang 2: thẻ sớm hơn mọi thẻ của trang thuộc trang 1
    const out = applyPendingToMyBookings(
      response([C], { page: 2, total: 11, totalPages: 2 }),
      "upcoming",
      pendingOf(undo(2, B)),
      [B],
    );
    expect(out.data.map((b) => b.id)).toEqual([3]);
    expect(out.meta.total).toBe(12);
  });

  it("trang đầy: chèn rồi cắt thẻ cuối đúng pageSize; tab Đã huỷ không chèn", () => {
    const full = response([A, C], { pageSize: 2, total: 4, totalPages: 2 });
    const out = applyPendingToMyBookings(full, "upcoming", pendingOf(undo(2, B)), [B]);
    expect(out.data.map((b) => b.id)).toEqual([1, 2]);
    const cancelled = applyPendingToMyBookings(
      { ...full, meta: { ...full.meta, tab: "cancelled" } },
      "cancelled",
      pendingOf(undo(2, B)),
      [B],
    );
    expect(cancelled.data.map((b) => b.id)).toEqual([1, 3]);
  });

  it("buildPendingRestores: chỉ lấy cancel-undo có ảnh chụp hợp lệ; mutation sau của đơn đó thắng", () => {
    expect(buildPendingRestores([undo(2, B), undo(3, { id: "x" })]).map((b) => b.id)).toEqual([2]);
    expect(buildPendingRestores([undo(2, B), entry("cancel", 2, 5)])).toEqual([]);
  });

  it("toPendingEntry mang theo snapshot", () => {
    const snapshot = { id: 2 };
    expect(
      toPendingEntry(["booking-status", "cancel-undo"], { bookingId: 2, snapshot }, 1)?.snapshot,
    ).toBe(snapshot);
  });
});

describe("T-5 danh sách /admin/bookings lọc theo trạng thái", () => {
  const listOf = (rows: ReturnType<typeof item>[]) => {
    const base = listResponse(rows);
    return { ...base, meta: { ...base.meta, total: 7 } };
  };

  it("lọc 'Đã xác nhận': đơn đang huỷ bị ẩn, đơn khác ở lại, tổng 7 → 6", () => {
    const out = applyPendingToAdminList(
      listOf([item({ id: 1 }), item({ id: 2 })]),
      "CONFIRMED",
      buildPendingMap([entry("cancel", 1)]),
    );
    expect(out.data.map((b) => b.id)).toEqual([2]);
    expect(out.meta.total).toBe(6);
  });

  it("lọc 'Đã huỷ': đơn đang hoàn tác huỷ (sang Đã xác nhận) bị ẩn, tổng trừ theo", () => {
    const out = applyPendingToAdminList(
      listOf([item({ id: 3, status: "CANCELLED" })]),
      "CANCELLED",
      buildPendingMap([entry("cancel-undo", 3, 1, "CONFIRMED")]),
    );
    expect(out.data).toEqual([]);
    expect(out.meta.total).toBe(6);
  });

  it("không lọc trạng thái: đơn ở lại, chỉ đổi trạng thái, tổng giữ nguyên", () => {
    const out = applyPendingToAdminList(
      listOf([item({ id: 1 }), item({ id: 2 })]),
      undefined,
      buildPendingMap([entry("cancel", 1)]),
    );
    expect(out.data.map((b) => [b.id, b.status])).toEqual([
      [1, "CANCELLED"],
      [2, "CONFIRMED"],
    ]);
    expect(out.meta.total).toBe(7);
  });

  it("lọc 'Đã huỷ': đơn đang huỷ vẫn ở lại (khớp bộ lọc), không trừ tổng", () => {
    const out = applyPendingToAdminList(
      listOf([item({ id: 1 })]),
      "CANCELLED",
      buildPendingMap([entry("cancel", 1)]),
    );
    expect(out.data.map((b) => b.status)).toEqual(["CANCELLED"]);
    expect(out.meta.total).toBe(7);
  });
});

describe("toPendingEntry (đọc mutation đang chờ)", () => {
  it("nhận khoá + biến đúng dạng", () => {
    expect(
      toPendingEntry(
        ["booking-status", "cancel-undo"],
        { bookingId: 5, restoreStatus: "PENDING" },
        9,
      ),
    ).toEqual({ action: "cancel-undo", bookingId: 5, restoreStatus: "PENDING", submittedAt: 9 });
  });

  it("bỏ qua mutation lạ: khoá khác, thiếu bookingId, bookingId không phải số", () => {
    expect(toPendingEntry(["booking-status", "move"], { bookingId: 5 }, 1)).toBeNull();
    expect(toPendingEntry(["booking-status", "cancel"], {}, 1)).toBeNull();
    expect(toPendingEntry(["booking-status", "cancel"], { bookingId: "5" }, 1)).toBeNull();
    expect(toPendingEntry(undefined, { bookingId: 5 }, 1)).toBeNull();
  });
});
