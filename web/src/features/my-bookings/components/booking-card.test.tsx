// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyBooking, MyBookingTab } from "../types";
import { BookingCard, cardFooter } from "./booking-card";

// my-account TC-115 (AC-01.1, AC-03.4, design 4.1): hiển thị thẻ đơn theo dữ liệu.

const NBSP = " ";

const base: MyBooking = {
  id: 123,
  // 18:00 – 19:00 VN Thứ Bảy 14/11/2026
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
  venue: {
    id: 1,
    slug: "clb-pickleball-sao-mai",
    name: "CLB Pickleball Sao Mai",
    address: "1 Lê Lợi",
    isActive: true,
  },
  recurring: null,
};

// 10:00 VN 12/11 – trước hạn huỷ
const BEFORE = Date.parse("2026-11-12T03:00:00.000Z");
const OVERDUE_TEXT = "Đã quá hạn huỷ online (trước giờ chơi 24 giờ)";

function renderCard(
  overrides: Partial<MyBooking> = {},
  { tab = "upcoming", serverNow = BEFORE }: { tab?: MyBookingTab; serverNow?: number | null } = {},
) {
  const onCancel = vi.fn();
  const onCancelSeries = vi.fn();
  const view = render(
    <ul>
      <BookingCard
        booking={{ ...base, ...overrides }}
        tab={tab}
        serverNow={serverNow}
        onCancel={onCancel}
        onCancelSeries={onCancelSeries}
      />
    </ul>,
  );
  return { onCancel, onCancelSeries, ...view };
}

afterEach(cleanup);

describe("BookingCard", () => {
  it("luôn có mã, cụm (link), sân, ngày có thứ, giờ, tổng, thanh toán tại sân, nhãn trạng thái", () => {
    const { container } = renderCard();
    const article = container.querySelector("li > article");
    expect(article).not.toBeNull();
    const text = article?.textContent ?? "";
    expect(text).toContain("#000123");
    expect(text).toContain("Sân 1 · Pickleball");
    expect(text).toContain("Thứ Bảy 14/11/2026");
    expect(text).toContain("18:00 – 19:00");
    expect(text).toContain(`300.000${NBSP}₫`);
    expect(text).toContain("Thanh toán tại sân");
    expect(text).toContain("Đã xác nhận");
    const link = screen.getByRole("link", { name: "CLB Pickleball Sao Mai" });
    expect(link.getAttribute("href")).toBe("/venues/clb-pickleball-sao-mai");
  });

  it("cancellable: nút Huỷ đơn có aria-label + hạn huỷ; bấm gọi onCancel", () => {
    const { onCancel } = renderCard();
    expect(screen.getByText("Huỷ được trước 18:00 Thứ Sáu 13/11/2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn #000123" }));
    expect(onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: 123 }));
  });

  it("CONFIRMED không cancellable ở tab Sắp tới: ghi chú quá hạn, không nút", () => {
    renderCard({ cancellable: false });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(OVERDUE_TEXT)).toBeTruthy();
  });

  it("cancellable nhưng giờ máy chủ đã qua hạn: ẩn nút, hiện ghi chú quá hạn", () => {
    renderCard({}, { serverNow: Date.parse("2026-11-13T11:00:00.001Z") });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(OVERDUE_TEXT)).toBeTruthy();
  });

  it("đúng hạn (serverNow = cancelDeadline) vẫn hiện nút", () => {
    renderCard({}, { serverNow: Date.parse("2026-11-13T11:00:00.000Z") });
    expect(screen.getByRole("button", { name: "Huỷ đơn #000123" })).toBeTruthy();
  });

  it("CONFIRMED đã qua (tab Đã qua): không nút, không ghi chú", () => {
    renderCard({ cancellable: false }, { tab: "past" });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(OVERDUE_TEXT)).toBeNull();
  });

  it("CHECKED_IN: nhãn Đã nhận sân, không nút, không ghi chú", () => {
    renderCard({ status: "CHECKED_IN", cancellable: false }, { tab: "past" });
    expect(screen.getByText("Đã nhận sân")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(OVERDUE_TEXT)).toBeNull();
  });

  it("CANCELLED có cancelledAt: dòng Đã huỷ lúc …", () => {
    renderCard(
      {
        status: "CANCELLED",
        cancellable: false,
        cancelDeadline: null,
        cancelledAt: "2026-11-13T10:05:00.000Z",
      },
      { tab: "cancelled" },
    );
    expect(screen.getByText("Đã huỷ lúc 17:05 Thứ Sáu 13/11/2026")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  // admin-bookings FE-7 (AC-03.6, Q4)
  it("sân huỷ hộ có lý do: 'Sân đã huỷ đơn này: <lý do>' dưới dòng Đã huỷ lúc", () => {
    renderCard(
      {
        status: "CANCELLED",
        cancellable: false,
        cancelDeadline: null,
        cancelledAt: "2026-11-13T10:05:00.000Z",
        cancelledBy: "ADMIN",
        cancelReason: "Sân 1 hỏng lưới",
      },
      { tab: "cancelled" },
    );
    expect(screen.getByText("Đã huỷ lúc 17:05 Thứ Sáu 13/11/2026")).toBeTruthy();
    const note = screen.getByText("Sân đã huỷ đơn này").closest("p");
    expect(note?.textContent).toBe("Sân đã huỷ đơn này: Sân 1 hỏng lưới");
    expect(screen.queryByRole("button", { name: "Xem thêm" })).toBeNull();
  });

  it("sân huỷ hộ không lý do: chỉ 'Sân đã huỷ đơn này'; khách tự huỷ: không ghi chú", () => {
    const cancelled = {
      status: "CANCELLED" as const,
      cancellable: false,
      cancelDeadline: null,
      cancelledAt: "2026-11-13T10:05:00.000Z",
    };
    renderCard({ ...cancelled, cancelledBy: "ADMIN", cancelReason: null }, { tab: "cancelled" });
    expect(screen.getByText("Sân đã huỷ đơn này").closest("p")?.textContent).toBe(
      "Sân đã huỷ đơn này",
    );
    cleanup();
    renderCard({ ...cancelled, cancelledBy: "CUSTOMER", cancelReason: null }, { tab: "cancelled" });
    expect(screen.queryByText(/Sân đã huỷ đơn này/)).toBeNull();
  });

  it("lý do dài: cắt 2 dòng + 'Xem thêm' / 'Thu gọn'; nội dung là văn bản thuần", () => {
    const reason = `<b>x</b> ${"Sân bảo trì lưới ".repeat(8)}`.trim();
    renderCard(
      {
        status: "CANCELLED",
        cancellable: false,
        cancelDeadline: null,
        cancelledAt: "2026-11-13T10:05:00.000Z",
        cancelledBy: "ADMIN",
        cancelReason: reason,
      },
      { tab: "cancelled" },
    );
    const note = screen.getByText("Sân đã huỷ đơn này").closest("p");
    expect(note?.className).toContain("line-clamp-2");
    expect(note?.querySelector("b")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Xem thêm" }));
    expect(note?.className).not.toContain("line-clamp-2");
    expect(screen.getByRole("button", { name: "Thu gọn" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
  });

  // admin-bookings TC-092 (QA bổ sung): lý do có thẻ HTML / thuộc tính sự kiện hiện nguyên văn,
  // không tạo phần tử b / img; lý do 300 ký tự có "Xem thêm"
  it("admin-bookings TC-092: lý do '<b>x</b> <img src=x onerror=alert(1)>' hiện nguyên văn, không tạo phần tử", () => {
    const reason = "<b>x</b> <img src=x onerror=alert(1)>";
    const { container } = renderCard(
      {
        status: "CANCELLED",
        cancellable: false,
        cancelDeadline: null,
        cancelledAt: "2026-11-13T10:05:00.000Z",
        cancelledBy: "ADMIN",
        cancelReason: reason,
      },
      { tab: "cancelled" },
    );
    const note = screen.getByText("Sân đã huỷ đơn này").closest("p");
    expect(note?.textContent).toBe(`Sân đã huỷ đơn này: ${reason}`);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });

  it("admin-bookings TC-092: lý do 300 ký tự → cắt 2 dòng + 'Xem thêm' (aria-expanded false → true)", () => {
    const reason = "a".repeat(300);
    renderCard(
      {
        status: "CANCELLED",
        cancellable: false,
        cancelDeadline: null,
        cancelledAt: "2026-11-13T10:05:00.000Z",
        cancelledBy: "ADMIN",
        cancelReason: reason,
      },
      { tab: "cancelled" },
    );
    const more = screen.getByRole("button", { name: "Xem thêm" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(screen.getByRole("button", { name: "Thu gọn" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(screen.getByText("Sân đã huỷ đơn này").closest("p")?.textContent).toContain(reason);
  });

  it("CANCELLED không có cancelledAt (seed cũ): không có dòng Đã huỷ lúc", () => {
    renderCard(
      { status: "CANCELLED", cancellable: false, cancelDeadline: null },
      { tab: "cancelled" },
    );
    expect(screen.queryByText(/Đã huỷ lúc/)).toBeNull();
  });

  it("cụm ngừng hoạt động: tên không có link", () => {
    renderCard({ venue: { ...base.venue, isActive: false } });
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("CLB Pickleball Sao Mai")).toBeTruthy();
  });

  it("đơn 23:00 – 24:00 hiện 24:00", () => {
    renderCard({ startAt: "2026-11-14T16:00:00.000Z", endAt: "2026-11-14T17:00:00.000Z" });
    expect(screen.getByText("23:00 – 24:00")).toBeTruthy();
  });
});

describe("cardFooter (gợi ý review 5: union mang mốc thời gian)", () => {
  it("nút huỷ mang hạn huỷ; đã huỷ mang giờ huỷ; quá hạn không mang gì", () => {
    expect(cardFooter(base, "upcoming", BEFORE)).toEqual({
      kind: "cancel",
      deadline: base.cancelDeadline,
    });
    expect(cardFooter(base, "upcoming", null)).toEqual({
      kind: "cancel",
      deadline: base.cancelDeadline,
    });
    expect(cardFooter({ ...base, cancellable: false }, "upcoming", BEFORE)).toEqual({
      kind: "overdue",
    });
    const cancelledAt = "2026-11-12T10:05:00.000Z";
    expect(
      cardFooter(
        { ...base, status: "CANCELLED", cancellable: false, cancelDeadline: null, cancelledAt },
        "cancelled",
        BEFORE,
      ),
    ).toEqual({ kind: "cancelled-at", cancelledAt });
  });

  it("cancellable nhưng thiếu cancelDeadline: không có nút huỷ", () => {
    expect(cardFooter({ ...base, cancelDeadline: null }, "upcoming", null)).toEqual({
      kind: "overdue",
    });
    expect(cardFooter({ ...base, cancelDeadline: null }, "past", null)).toBeNull();
  });
});

// recurring TC-108 (AC-03.1, AC-03.2, Q-QA-06)
describe("BookingCard – buổi của chuỗi định kỳ", () => {
  const recurring = {
    id: 12,
    index: 3,
    weeks: 8,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    cancellableCount: 5,
  };
  const SERIES_BUTTON = "Huỷ cả chuỗi định kỳ #12";

  it("nhãn Định kỳ, Buổi k/n, 2 nút; bấm gọi onCancelSeries với mã chuỗi", () => {
    const { onCancelSeries } = renderCard({ recurring });
    expect(screen.getByText("Định kỳ")).toBeTruthy();
    expect(screen.getByText("Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Huỷ đơn #000123" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: SERIES_BUTTON }));
    expect(onCancelSeries).toHaveBeenCalledWith(12);
  });

  it("buổi không tự huỷ được: có Huỷ cả chuỗi, không có Huỷ đơn", () => {
    renderCard({ recurring, cancellable: false });
    expect(screen.getByRole("button", { name: SERIES_BUTTON })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Huỷ đơn #000123" })).toBeNull();
    expect(screen.getByText(OVERDUE_TEXT)).toBeTruthy();
  });

  it("đã nhận sân ở tab Sắp tới vẫn có nút chuỗi", () => {
    renderCard({ recurring, status: "CHECKED_IN", cancellable: false });
    expect(screen.getByRole("button", { name: SERIES_BUTTON })).toBeTruthy();
  });

  it("cancellableCount 0: không có nút chuỗi", () => {
    renderCard({ recurring: { ...recurring, cancellableCount: 0 } });
    expect(screen.queryByRole("button", { name: SERIES_BUTTON })).toBeNull();
  });

  it.each(["past", "cancelled"] as const)("tab %s: có nhãn, không có nút chuỗi", (tab) => {
    renderCard({ recurring, cancellable: false }, { tab });
    expect(screen.getByText("Định kỳ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: SERIES_BUTTON })).toBeNull();
  });

  it("đơn một lần: không nhãn, không nút chuỗi", () => {
    renderCard();
    expect(screen.queryByText("Định kỳ")).toBeNull();
    expect(screen.queryByRole("button", { name: /chuỗi/ })).toBeNull();
  });
});

// admin-calendar-dnd TC-162 (AC-04.2): ghi chú "Sân đã đổi lịch đơn này (trước: …)" theo giờ VN.
describe("TC-162 ghi chú đổi lịch", () => {
  const FROM = {
    courtName: "Sân 1",
    startAt: "2026-12-09T11:00:00.000Z", // 18:00 VN 09/12
    endAt: "2026-12-09T12:30:00.000Z",
  };

  it("có rescheduledFrom → dòng ghi chú với sân, ngày dd/MM/yyyy, giờ VN", () => {
    renderCard({ rescheduledFrom: FROM });
    expect(
      screen.getByText("Sân đã đổi lịch đơn này (trước: Sân 1 · 09/12/2026 18:00 – 19:30)"),
    ).toBeTruthy();
  });

  it("đúng giờ VN khi máy chạy TZ khác (17:30Z = 00:30 VN hôm sau)", () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = "America/Los_Angeles";
      renderCard({
        rescheduledFrom: {
          courtName: "Sân 3",
          startAt: "2026-12-09T17:30:00.000Z",
          endAt: "2026-12-09T19:00:00.000Z",
        },
      });
      expect(
        screen.getByText("Sân đã đổi lịch đơn này (trước: Sân 3 · 10/12/2026 00:30 – 02:00)"),
      ).toBeTruthy();
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });

  it.each([null, undefined])("rescheduledFrom = %s → không có dòng ghi chú", (value) => {
    renderCard({ rescheduledFrom: value });
    expect(screen.queryByText(/Sân đã đổi lịch đơn này/)).toBeNull();
  });
});

describe("tet-theme thẻ vé (B-11)", () => {
  it("chỉ thẻ ở tab Sắp tới có data-ticket; tab khác như cũ; nút và nội dung vẫn đủ", () => {
    const { container } = renderCard();
    const card = container.querySelector('article[data-season-slot="ticket-body"]')!;
    expect(card.hasAttribute("data-ticket")).toBe(true);
    expect(card.className).toContain("data-season=tet");
    expect(screen.getByRole("button", { name: /Huỷ/ })).toBeTruthy();
    cleanup();
    const past = renderCard({}, { tab: "past" }).container;
    expect(past.querySelector("article[data-ticket]")).toBeNull();
  });
});

describe("noel-nang-cao vé (TC-557)", () => {
  it("article ticket-body, ul ngày/giờ ticket-stamp; nút vẫn đủ", () => {
    const { container } = renderCard();
    const li = container.querySelector("li")!;
    expect(li.querySelector('article[data-season-slot="ticket-body"]')).toBeTruthy();
    const stamp = li.querySelector('[data-season-slot="ticket-stamp"]')!;
    expect(stamp.className).toContain("relative");
    expect(stamp.textContent).toContain("18:00 – 19:00");
    expect(screen.getByRole("button", { name: /Huỷ/ })).toBeTruthy();
  });
});
