// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { booking, court, schedule } from "./fixtures";
import type { StaffSchedule } from "./types";
import { useBookingSheet } from "./use-booking-sheet";

// Trạng thái bảng chi tiết + hộp check-in (review Nên sửa 2): gắn với (đơn, cụm, ngày).

afterEach(cleanup);

const SLUG = "clb-pickleball-sao-mai";

function setup(initial: StaffSchedule | undefined, slug: string | null = SLUG) {
  return renderHook(({ s, v }) => useBookingSheet(s, v), {
    initialProps: { s: initial, v: slug },
  });
}

describe("useBookingSheet", () => {
  it("mở đơn → bảng mở với đơn + tên sân; mở hộp check-in; đóng bảng → đóng cả hộp", () => {
    const { result } = setup(schedule());
    expect(result.current.sheetOpen).toBe(false);
    act(() => result.current.openBooking(101));
    expect(result.current.sheetOpen).toBe(true);
    expect(result.current.selected?.booking.id).toBe(101);
    expect(result.current.selected?.courtName).toBe("Sân 1");
    act(() => result.current.setDialogOpen(true));
    expect(result.current.dialogOpen).toBe(true);
    act(() => result.current.closeSheet());
    expect(result.current.sheetOpen).toBe(false);
    expect(result.current.dialogOpen).toBe(false);
  });

  it("chưa có lịch hoặc chưa có cụm: openBooking không làm gì", () => {
    const { result } = setup(undefined);
    act(() => result.current.openBooking(101));
    expect(result.current.sheetOpen).toBe(false);
    const noSlug = setup(schedule(), null);
    act(() => noSlug.result.current.openBooking(101));
    expect(noSlug.result.current.sheetOpen).toBe(false);
  });

  it("dữ liệu đơn đổi (polling) → selected theo bản mới", () => {
    const { result, rerender } = setup(schedule());
    act(() => result.current.openBooking(101));
    const updated = schedule({
      courts: [court({ bookings: [booking({ status: "CHECKED_IN" })] })],
    });
    rerender({ s: updated, v: SLUG });
    expect(result.current.sheetOpen).toBe(true);
    expect(result.current.selected?.booking.status).toBe("CHECKED_IN");
  });

  it("đơn biến mất khỏi lịch → bảng + hộp đóng, vẫn giữ bản cuối để nội dung không trống", () => {
    const { result, rerender } = setup(schedule());
    act(() => result.current.openBooking(101));
    act(() => result.current.setDialogOpen(true));
    rerender({ s: schedule({ courts: [court({ bookings: [] })] }), v: SLUG });
    expect(result.current.sheetOpen).toBe(false);
    expect(result.current.dialogOpen).toBe(false);
    expect(result.current.selected?.booking.id).toBe(101);
  });

  it("sang ngày mới (Q-QA-04) hoặc đổi cụm → bảng đóng, không tự mở lại khi quay về", () => {
    const { result, rerender } = setup(schedule());
    act(() => result.current.openBooking(101));
    act(() => result.current.setDialogOpen(true));
    rerender({ s: schedule({ date: "2026-11-20" }), v: SLUG });
    expect(result.current.sheetOpen).toBe(false);
    expect(result.current.dialogOpen).toBe(false);

    const other = setup(schedule());
    act(() => other.result.current.openBooking(101));
    other.rerender({ s: schedule(), v: "san-the-thao-anh-duong" });
    expect(other.result.current.sheetOpen).toBe(false);
  });
});
