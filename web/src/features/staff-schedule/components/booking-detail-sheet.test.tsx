// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { booking } from "../fixtures";
import type { StaffBooking } from "../types";
import { BookingDetailSheet } from "./booking-detail-sheet";

// staff-schedule TC-089 phần bảng chi tiết (AC-03.1..03.3, AC-05.1): thông tin, tel:, không email,
// nút check-in theo giờ máy chủ.

afterEach(cleanup);

const vn = (hhmm: string) => Date.parse(`2026-11-19T${hhmm}:00.000+07:00`);

function renderSheet(b: StaffBooking, serverNow: number | null, onCheckIn = vi.fn()) {
  const utils = render(
    <BookingDetailSheet
      booking={b}
      courtName="Sân 1"
      date="2026-11-19"
      open
      onOpenChange={() => {}}
      serverNow={serverNow}
      onCheckIn={onCheckIn}
    />,
  );
  return { ...utils, onCheckIn };
}

describe("TC-089 BookingDetailSheet", () => {
  it("D101 trong cửa sổ: đủ thông tin, link tel:, không email, nút Check-in bật cao 48px", () => {
    renderSheet(booking(), vn("17:45"));
    const dialog = screen.getByRole("dialog");
    expect(screen.getByText("Đơn #000101")).toBeTruthy();
    expect(dialog.textContent).toContain("18:00 – 19:30, 19/11/2026");
    expect(dialog.textContent).toContain("Nguyễn Văn An");
    expect(dialog.textContent).toContain("270.000");
    expect(dialog.textContent).toContain("Thanh toán tại sân");
    expect(dialog.textContent).toContain("Đã xác nhận");
    const link = screen.getByRole("link", { name: /0901 234 567/ });
    expect(link.getAttribute("href")).toBe("tel:0901234567");
    expect(document.body.innerHTML).not.toContain("@");
    const button = screen.getByRole("button", { name: "Check-in" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.className).toContain("h-12");
  });

  it("khách không có số: 'Chưa có số điện thoại', không link", () => {
    renderSheet(
      booking({ customer: { name: "Khách KP", phone: null, contactMasked: false } }),
      vn("17:45"),
    );
    expect(screen.getByText("Chưa có số điện thoại")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("C-1 contactMasked: SĐT đã che hiện nguyên văn, không link tel:, có chú thích", () => {
    renderSheet(
      booking({ customer: { name: "Khách thật", phone: "09******67", contactMasked: true } }),
      vn("17:45"),
    );
    expect(screen.getByText("09******67")).toBeTruthy();
    expect(screen.getByText("Đã ẩn trên bản demo")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.body.innerHTML).not.toContain("tel:");
  });

  it("đơn định kỳ: 'Định kỳ – buổi 3/8'", () => {
    renderSheet(booking({ recurring: { index: 3, weeks: 8 } }), vn("17:45"));
    expect(screen.getByText(/Định kỳ – buổi 3\/8/)).toBeTruthy();
  });

  it("đã check-in: dòng người / lúc check-in, không nút; không còn tài khoản → bỏ vế 'bởi'", () => {
    const checked = booking({
      status: "CHECKED_IN",
      checkedInAt: "2026-11-19T10:52:00.000Z",
      checkedInBy: { name: "Nhân viên QA" },
    });
    const { unmount } = renderSheet(checked, vn("17:55"));
    expect(screen.getByText("Đã nhận sân lúc 17:52 – bởi Nhân viên QA")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();
    unmount();
    renderSheet({ ...checked, checkedInBy: null }, vn("17:55"));
    expect(screen.getByText("Đã nhận sân lúc 17:52")).toBeTruthy();
  });

  it("chưa tới giờ: nút mờ + aria-describedby 'Mở check-in lúc 17:30'; qua opensAt → tự bật", () => {
    const { rerender } = renderSheet(booking(), vn("17:20"));
    const button = screen.getByRole("button", { name: "Check-in" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    const hint = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Mở check-in lúc 17:30");
    rerender(
      <BookingDetailSheet
        booking={booking()}
        courtName="Sân 1"
        date="2026-11-19"
        open
        onOpenChange={() => {}}
        serverNow={vn("17:30")}
        onCheckIn={() => {}}
      />,
    );
    expect((screen.getByRole("button", { name: "Check-in" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(screen.queryByText(/Mở check-in lúc/)).toBeNull();
  });

  it("đã kết thúc / chưa xác nhận: không nút, câu tương ứng", () => {
    const { unmount } = renderSheet(booking(), vn("19:30"));
    expect(screen.getByText("Đơn đã kết thúc")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();
    unmount();
    renderSheet(booking({ status: "PENDING" }), vn("17:45"));
    expect(screen.getByText("Đơn chưa xác nhận")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();
  });
});
