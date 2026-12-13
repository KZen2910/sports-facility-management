import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { startSession, ME_QUERY_KEY } from "@/features/auth/hooks";
import { availabilityKey, venueAvailabilityKey } from "@/features/browse/api";
import { applyCancelled, applySeriesCancelled, myBookingsKey, myRecurringKey } from "./api";
import type { MyBooking, MyBookingsResponse } from "./types";

// my-account TC-117 (bắt buộc, design 4.1 + mục 5): cache theo phiên và invalidate sau khi huỷ.

const booking = (overrides: Partial<MyBooking> = {}): MyBooking => ({
  id: 123,
  startAt: "2026-11-14T11:00:00.000Z",
  endAt: "2026-11-14T12:00:00.000Z",
  totalPrice: "300000",
  status: "CONFIRMED",
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  cancellable: true,
  cancelDeadline: "2026-11-13T11:00:00.000Z",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: "sao-mai", name: "CLB Sao Mai", address: "1 A", isActive: true },
  recurring: null,
  ...overrides,
});

const list = (items: MyBooking[]): MyBookingsResponse => ({
  data: items,
  meta: {
    tab: "upcoming",
    page: 1,
    pageSize: 10,
    total: items.length,
    totalPages: 1,
    serverTime: "2026-11-12T10:00:00.000Z",
  },
});

describe("myBookingsKey", () => {
  it('không bắt đầu bằng "me"', () => {
    const key = myBookingsKey("upcoming", 1);
    expect(key).toEqual(["my-bookings", "upcoming", 1]);
    expect(key[0]).not.toBe(ME_QUERY_KEY[0]);
  });

  it("startSession với khách khác xoá đơn của phiên trước", () => {
    const qc = new QueryClient();
    qc.setQueryData(myBookingsKey("upcoming", 1), list([booking()]));
    qc.setQueryData(myBookingsKey("past", 2), list([booking({ id: 9 })]));
    startSession(qc, {
      id: 2,
      name: "Khách B",
      email: "b@x.vn",
      phone: null,
      role: "CUSTOMER",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    });
    expect(qc.getQueryData(myBookingsKey("upcoming", 1))).toBeUndefined();
    expect(qc.getQueryData(myBookingsKey("past", 2))).toBeUndefined();
    expect(qc.getQueryData(ME_QUERY_KEY)).toMatchObject({ id: 2 });
  });

  it('startSession chỉ giữ đúng key ["me"]; key ["me", ...] của phiên trước bị xoá', () => {
    const qc = new QueryClient();
    qc.setQueryData(ME_QUERY_KEY, { id: 1 });
    qc.setQueryData(["me", "bookings"], { secret: true });
    qc.setQueryData(["me", 1], { secret: true });
    startSession(qc, {
      id: 2,
      name: "Khách B",
      email: "b@x.vn",
      phone: null,
      role: "CUSTOMER",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    });
    expect(qc.getQueryData(["me", "bookings"])).toBeUndefined();
    expect(qc.getQueryData(["me", 1])).toBeUndefined();
    expect(qc.getQueryData(ME_QUERY_KEY)).toMatchObject({ id: 2 });
  });
});

describe("applyCancelled", () => {
  it("đơn rời tab Sắp tới trong cache, invalidate cả 3 tab và lưới đúng ngày VN", async () => {
    const qc = new QueryClient();
    qc.setQueryData(myBookingsKey("upcoming", 1), list([booking(), booking({ id: 7 })]));
    const spy = vi.spyOn(qc, "invalidateQueries");
    const cancelled = booking({
      status: "CANCELLED",
      cancellable: false,
      cancelDeadline: null,
      cancelledAt: "2026-11-12T10:05:00.000Z",
    });

    await applyCancelled(qc, cancelled);

    const data = qc.getQueryData<MyBookingsResponse>(myBookingsKey("upcoming", 1));
    // Đơn vừa huỷ rời tab "Sắp tới" ngay (kết quả máy chủ ghi vào cache), tổng số giảm 1
    expect(data?.data.map((b) => b.id)).toEqual([7]);
    expect(data?.meta.total).toBe(1);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["my-bookings"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: availabilityKey("sao-mai", "2026-11-14") });
  });

  it.each([
    // 23:00–24:00 VN ngày 13/11 = 16:00Z–17:00Z
    ["2026-11-13", "2026-11-13T16:00:00.000Z", "2026-11-13T17:00:00.000Z"],
    // 00:00–01:00 VN ngày 14/11 = 17:00Z–18:00Z ngày 13
    ["2026-11-14", "2026-11-13T17:00:00.000Z", "2026-11-13T18:00:00.000Z"],
  ])("lưới ngày VN %s cho đơn bắt đầu %s", async (date, startAt, endAt) => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    await applyCancelled(qc, booking({ startAt, endAt, status: "CANCELLED" }));
    expect(spy).toHaveBeenCalledWith({ queryKey: availabilityKey("sao-mai", date) });
  });
});

// recurring TC-107 (design 4.3)
describe("cache chuỗi định kỳ", () => {
  it("applyCancelled không đụng cache của chuỗi (cùng tiền tố, khác dạng dữ liệu)", async () => {
    const qc = new QueryClient();
    const series = { data: { id: 12, sessions: [] }, meta: { serverTime: "x" } };
    qc.setQueryData(myRecurringKey(12), series);
    qc.setQueryData(myBookingsKey("upcoming", 1), list([booking()]));
    await applyCancelled(qc, booking({ status: "CANCELLED" }));
    expect(qc.getQueryData(myRecurringKey(12))).toEqual(series);
  });

  it("huỷ chuỗi: tải lại đơn của tôi và lưới mọi ngày của cụm", async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    await applySeriesCancelled(qc, "sao-mai");
    expect(spy).toHaveBeenCalledWith({ queryKey: ["my-bookings"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: venueAvailabilityKey("sao-mai") });
    expect(availabilityKey("sao-mai", "2026-11-14").slice(0, 3)).toEqual([
      ...venueAvailabilityKey("sao-mai"),
    ]);
  });
});
