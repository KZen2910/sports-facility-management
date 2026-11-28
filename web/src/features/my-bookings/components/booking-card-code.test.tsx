// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyBooking } from "../types";
import { BookingCard, canShowCheckInCode } from "./booking-card";

// ui-polish đợt 6 (wave6 1.4): nút "Mã check-in" chỉ ở đơn CONFIRMED sắp tới chưa kết thúc.

const base: MyBooking = {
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
  venue: { id: 1, slug: "sao-mai", name: "CLB Sao Mai", address: "1 Lê Lợi", isActive: true },
  recurring: null,
};
const BEFORE_END = Date.parse("2026-11-14T11:30:00.000Z");
const AFTER_END = Date.parse("2026-11-14T12:00:01.000Z");

afterEach(cleanup);

describe("canShowCheckInCode", () => {
  it("đơn đã xác nhận, sắp tới, chưa kết thúc → có", () => {
    expect(canShowCheckInCode(base, "upcoming", BEFORE_END)).toBe(true);
    expect(canShowCheckInCode(base, "upcoming", null)).toBe(true);
  });

  it("đã kết thúc / sai tab / sai trạng thái → không", () => {
    expect(canShowCheckInCode(base, "upcoming", AFTER_END)).toBe(false);
    expect(canShowCheckInCode(base, "past", BEFORE_END)).toBe(false);
    for (const status of ["PENDING", "CHECKED_IN", "CANCELLED"] as const) {
      expect(canShowCheckInCode({ ...base, status }, "upcoming", BEFORE_END)).toBe(false);
    }
  });
});

describe("BookingCard – nút Mã check-in", () => {
  const renderCard = (booking: MyBooking, onShowCode?: (b: MyBooking) => void) =>
    render(
      <ul>
        <BookingCard
          booking={booking}
          tab="upcoming"
          serverNow={BEFORE_END}
          onCancel={vi.fn()}
          onCancelSeries={vi.fn()}
          onShowCode={onShowCode}
        />
      </ul>,
    );

  it("bấm gọi onShowCode với đơn của thẻ", () => {
    const onShowCode = vi.fn();
    renderCard(base, onShowCode);
    fireEvent.click(screen.getByRole("button", { name: "Mã check-in đơn #000123" }));
    expect(onShowCode).toHaveBeenCalledWith(base);
  });

  it("không có onShowCode hoặc đơn đã huỷ → không có nút", () => {
    renderCard(base);
    expect(screen.queryByRole("button", { name: /Mã check-in/ })).toBeNull();
    cleanup();
    renderCard({ ...base, status: "CANCELLED", cancelledAt: "2026-11-13T00:00:00.000Z" }, vi.fn());
    expect(screen.queryByRole("button", { name: /Mã check-in/ })).toBeNull();
  });
});
