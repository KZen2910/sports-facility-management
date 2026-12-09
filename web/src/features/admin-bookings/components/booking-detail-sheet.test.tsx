// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detailResponse } from "../fixtures";
import type { AdminBookingDetail } from "../types";
import { BookingDetailSheet } from "./booking-detail-sheet";

// admin-bookings TC-109 (bắt buộc) – phần bảng chi tiết: id sai dạng, 404, lỗi, tải, nội dung
// AC-02.1 / AC-02.2, nút huỷ theo `cancellable` / `cancellableCount` (Q-QA-07), focus khi đóng
// (Q-QA-06).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();
const requests: string[] = [];

function serve(handler: (url: string) => Response | Promise<Response>) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    requests.push(url);
    return handler(url);
  });
}

/** Trang giả: h1 + (tuỳ chọn) dòng mở đơn #000123; bảng mở theo `initial`. */
function Harness({ initial, withRow }: { initial: string | null; withRow: boolean }) {
  const [param, setParam] = useState<string | null>(initial);
  const headingRef = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>
        Đơn đặt sân
      </h1>
      {withRow && (
        <button type="button" data-booking-id="123" onClick={() => setParam("123")}>
          Dòng #000123
        </button>
      )}
      <BookingDetailSheet
        bookingParam={param}
        headingRef={headingRef}
        onClose={() => setParam(null)}
      />
    </>
  );
}

function setup(initial: string | null, withRow = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Harness initial={initial} withRow={withRow} />
    </QueryClientProvider>,
  );
}

const serveDetail = (overrides: Partial<AdminBookingDetail> = {}) =>
  serve(() => json(200, detailResponse(overrides)));

beforeEach(() => {
  fetchMock.mockReset();
  requests.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-109 bảng chi tiết – trạng thái", () => {
  it("?bookingId=abc → 'Không tìm thấy đơn', không request", async () => {
    serveDetail();
    setup("abc");
    expect(await screen.findByText("Không tìm thấy đơn")).toBeTruthy();
    expect(requests).toHaveLength(0);
  });

  it("404 → 'Không tìm thấy đơn'", async () => {
    serve(() => json(404, { error: { code: "NOT_FOUND", message: "x" } }));
    setup("999");
    expect(await screen.findByText("Không tìm thấy đơn")).toBeTruthy();
    expect(requests).toEqual(["/api/admin/bookings/999"]);
  });

  it("đang tải: skeleton; lỗi 500 → 'Không tải được chi tiết đơn' + Thử lại", async () => {
    let fail = true;
    serve(() =>
      fail
        ? json(500, { error: { code: "INTERNAL_ERROR", message: "x" } })
        : json(200, detailResponse()),
    );
    setup("123");
    expect(screen.getByTestId("detail-skeleton")).toBeTruthy();
    await screen.findByText("Không tải được chi tiết đơn");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("an@example.com")).toBeTruthy();
  });
});

describe("TC-109 bảng chi tiết – nội dung", () => {
  it("AC-02.1, AC-02.2: tel:, mailto:, định kỳ + link chuỗi, lịch sử, nút huỷ", async () => {
    serveDetail();
    setup("123");
    expect(await screen.findByText("an@example.com")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Đơn #000123" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /0901 234 567/ }).getAttribute("href")).toBe(
      "tel:0901234567",
    );
    expect(screen.getByRole("link", { name: /an@example.com/ }).getAttribute("href")).toBe(
      "mailto:an@example.com",
    );
    expect(
      screen.getByText("Định kỳ #12 · Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30", {
        normalizer: (s) => s.replace(/\s+/g, " ").trim(),
      }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Xem các buổi của chuỗi" }).getAttribute("href")).toBe(
      "/admin/bookings?recurringId=12",
    );
    expect(screen.getByText("Đặt lúc 10:15 20/11/2026")).toBeTruthy();
    expect(screen.getByText(/450\.000/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Huỷ đơn" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Huỷ các buổi còn lại của chuỗi" })).toBeTruthy();
  });

  it("C-1 contactMasked: SĐT / email đã che hiện nguyên văn, không tel: / mailto:, có chú thích", async () => {
    serveDetail({
      customer: {
        name: "Khách thật",
        phone: "09******67",
        email: "t***@test.local",
        contactMasked: true,
      },
    });
    setup("123");
    expect(await screen.findByText("t***@test.local")).toBeTruthy();
    expect(screen.getByText("09******67")).toBeTruthy();
    expect(screen.getAllByText("Đã ẩn trên bản demo")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: /\*/ })).toBeNull();
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('a[href^="tel:"], a[href^="mailto:"]')).toBeNull();
  });

  it("không huỷ được, chuỗi hết buổi: không có nút nào", async () => {
    serveDetail({
      status: "CHECKED_IN",
      cancellable: false,
      recurring: {
        ...detailResponse().data.recurring!,
        cancellableCount: 0,
        cancellableFrom: null,
        cancellableTo: null,
      },
    });
    setup("123");
    await screen.findByText("an@example.com");
    expect(screen.queryByRole("button", { name: "Huỷ đơn" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Huỷ các buổi còn lại của chuỗi" })).toBeNull();
  });

  it.each([
    [
      "đã huỷ",
      {
        status: "CANCELLED" as const,
        cancelledAt: "2026-11-22T02:00:00.000Z",
        cancelledBy: "CUSTOMER" as const,
      },
    ],
    ["đã qua", { status: "CONFIRMED" as const, date: "2026-11-17" }],
  ])(
    "Q-QA-07: buổi %s, cancellableCount 6 → không 'Huỷ đơn' nhưng CÓ nút chuỗi",
    async (_, extra) => {
      serveDetail({ cancellable: false, ...extra });
      setup("123");
      await screen.findByText("an@example.com");
      expect(screen.queryByRole("button", { name: "Huỷ đơn" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Huỷ các buổi còn lại của chuỗi" }));
      expect(await screen.findByText("Sẽ huỷ 6 buổi (24/11/2026 – 29/12/2026)")).toBeTruthy();
      expect(screen.getByRole("alertdialog", { name: "Huỷ chuỗi định kỳ #12?" })).toBeTruthy();
    },
  );
});

describe("TC-109 focus khi đóng (Q-QA-06)", () => {
  it("mở bằng bấm dòng → Esc → focus về dòng", async () => {
    serveDetail();
    setup(null, true);
    const row = screen.getByRole("button", { name: "Dòng #000123" });
    row.focus();
    fireEvent.click(row);
    await screen.findByText("an@example.com");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("mở từ link, dòng của đơn có trên trang → nút Đóng → focus về dòng đó", async () => {
    serveDetail();
    setup("123", true);
    await screen.findByText("an@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Dòng #000123" })),
    );
  });

  it("mở từ link, đơn không có trên trang → focus h1 (không về body)", async () => {
    serveDetail();
    setup("123", false);
    await screen.findByText("an@example.com");
    await act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })),
    );
  });
});

describe("BUG-01 Esc trong hộp huỷ chỉ đóng hộp (TC-127)", () => {
  const sheetOpen = () => screen.queryByRole("dialog") !== null;
  const cancelButton = () => screen.getByRole("button", { name: "Huỷ đơn" });

  it("gõ nhanh: bấm 'Huỷ đơn', Tab, Tab, Esc liên tiếp → hộp đóng, bảng còn, focus 'Huỷ đơn'", async () => {
    serveDetail();
    setup("123");
    await screen.findByText("an@example.com");
    fireEvent.click(cancelButton());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sheetOpen()).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(cancelButton()));

    // Hộp đã đóng hẳn: Esc tiếp theo đóng bảng như thường
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(sheetOpen()).toBe(false));
  });

  it("Esc tới trước khi hộp kịp vẽ (bấm và Esc trong cùng một nhịp) → bảng không đóng", async () => {
    serveDetail();
    setup("123");
    await screen.findByText("an@example.com");
    const button = cancelButton();
    button.focus();
    // Không qua act: React chưa vẽ hộp khi Esc tới, lớp trên cùng vẫn là bảng chi tiết
    button.click();
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(sheetOpen()).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(cancelButton());
  });

  it("hộp huỷ chuỗi: Esc ngay sau khi mở chỉ đóng hộp", async () => {
    serveDetail();
    setup("123");
    await screen.findByText("an@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Huỷ các buổi còn lại của chuỗi" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sheetOpen()).toBe(true);
  });
});

// admin-calendar-dnd TC-161 (AC-01.7, AC-05.1, AC-05.3): nút "Dời đơn" theo `movable`, lịch sử dời.
describe("TC-161 nút Dời đơn và lịch sử dời", () => {
  const MOVE_ITEM = {
    id: 9,
    kind: "MOVE" as const,
    at: "2026-11-21T03:05:00.000Z",
    actor: { name: "Nguyễn Văn Quản" },
    from: {
      courtName: "Sân 1",
      startAt: "2026-11-27T11:00:00.000Z",
      endAt: "2026-11-27T12:30:00.000Z",
      totalPrice: "300000",
    },
    to: {
      courtName: "Sân 2",
      startAt: "2026-11-28T11:00:00.000Z",
      endAt: "2026-11-28T12:30:00.000Z",
      totalPrice: "450000",
    },
  };

  it("movable=true: có nút 'Dời đơn'; bấm mở hộp 'Dời đơn #000123'", async () => {
    serve((url) =>
      url.includes("/move-options")
        ? json(200, { data: { courts: [] }, meta: { serverTime: "x" } })
        : json(200, detailResponse({ movable: true })),
    );
    setup("123");
    await screen.findByText("an@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Dời đơn" }));
    expect(await screen.findByRole("dialog", { name: "Dời đơn #000123" })).toBeTruthy();
  });

  it.each([
    ["đã check-in", { status: "CHECKED_IN" as const, cancellable: false }],
    ["đã huỷ", { status: "CANCELLED" as const, cancellable: false }],
    ["đơn ngoài seed của Quản lý demo", {}],
  ])("movable=false (%s): không có nút 'Dời đơn'", async (_name, overrides) => {
    serveDetail({ ...overrides, movable: false });
    setup("123");
    await screen.findByText("an@example.com");
    expect(screen.queryByRole("button", { name: "Dời đơn" })).toBeNull();
  });

  it("lịch sử có dòng 'Dời lúc … bởi Quản lý …' theo thứ tự thời gian", async () => {
    serveDetail({ moves: [MOVE_ITEM] });
    setup("123");
    await screen.findByText("an@example.com");
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    const move = items.findIndex((t) =>
      t.startsWith("Dời lúc 10:05 21/11/2026 bởi Quản lý Nguyễn Văn Quản"),
    );
    expect(move).toBeGreaterThan(0);
    expect(items[move]).toContain("Sân 1 · 27/11 18:00 – 19:30 → Sân 2 · 28/11 18:00 – 19:30");
    expect(items[move - 1]).toBe("Đặt lúc 10:15 20/11/2026");
  });
});
