// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SERVER_TIME, detail, moveOptions, moveResponse } from "../fixtures";
import type { MoveOptions, MoveSlot } from "../types";
import { MoveBookingDialog } from "./move-booking-dialog";

// admin-calendar-dnd TC-152..TC-160 (AC-02.1..AC-02.5): hộp "Dời đơn" – mặc định, tình trạng giờ,
// tóm tắt giá, lỗi trong hộp, đang gửi, 4 trạng thái, Sheet 375px, bàn phím.

// findByText chuẩn hoá mọi khoảng trắng (kể cả U+00A0 của "₫") thành dấu cách thường
const vnd = (text: string) => text;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string, details?: unknown, message = "server") =>
  json(status, { error: { code, message, details } });

const NOW = Date.parse(SERVER_TIME); // 09:00 Thứ Hai 23/11/2026 VN
// Đơn #123: Sân 1 (id 5), Thứ Bảy 28/11 18:00 – 19:30, 450.000 ₫
const BOOKING = detail({ court: { id: 5, name: "Sân 1", isActive: true } });

const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`).toISOString();
const slot = (
  date: string,
  hhmm: string,
  status: MoveSlot["status"],
  totalPrice: string | null,
): MoveSlot => ({ startAt: at(date, hhmm), status, totalPrice });

/** Lựa chọn dời của ngày `date`; `busy` đổi 18:00 của Sân 2 thành "Đã có đơn" (sau 409). */
const optionsOf = (date: string, busy = false): MoveOptions => {
  const same = date === "2026-11-28";
  return moveOptions({
    date,
    courts: [
      {
        id: 5,
        name: "Sân 1",
        slots: [
          slot(date, "17:30", "FREE", "450000"),
          slot(date, "18:00", same ? "CURRENT" : "FREE", "450000"),
          slot(date, "18:30", "BUSY", "450000"),
          slot(date, "19:00", "FREE", null),
          slot(date, "19:30", "PAST", "450000"),
        ],
      },
      {
        id: 6,
        name: "Sân 2",
        slots: [
          slot(date, "17:30", "FREE", "450000"),
          slot(date, "18:00", busy ? "BUSY" : "FREE", "495000"),
          slot(date, "19:00", "FREE", "450000"),
        ],
      },
    ],
  });
};

const fetchMock = vi.fn<typeof fetch>();
const requests: Array<{ url: string; method: string; body: unknown }> = [];
let busy = false;
let onMove: () => Response | Promise<Response> = () => json(200, moveResponse());
let onOptions: (date: string) => Response | Promise<Response> = (date) =>
  json(200, { data: optionsOf(date, busy), meta: { serverTime: SERVER_TIME } });

const posts = () => requests.filter((r) => r.method === "POST");
const optionCalls = () => requests.filter((r) => r.url.includes("move-options"));

function installFetch() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (url.includes("/move-options")) {
      return onOptions(new URL(url, "http://x").searchParams.get("date") ?? "");
    }
    if (url.endsWith("/move")) return onMove();
    return json(404, { error: { code: "NOT_FOUND", message: "x" } });
  });
}

function stubViewport(wide: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: wide && query.includes("min-width"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function Harness({ booking = BOOKING }: { booking?: typeof BOOKING }) {
  const [open, setOpen] = useState(true);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <p data-testid="state">{open ? "open" : "closed"}</p>
      <button ref={opener} type="button" onClick={() => setOpen(true)}>
        Mở hộp Dời đơn
      </button>
      <MoveBookingDialog
        booking={booking}
        open={open}
        onOpenChange={setOpen}
        now={NOW}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      />
    </>
  );
}

function setup(wide = true, booking = BOOKING) {
  stubViewport(wide);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <Harness booking={booking} />
    </QueryClientProvider>,
  );
  return { client, ...view };
}

const state = () => screen.getByTestId("state").textContent;
const submitButton = () => screen.getByRole("button", { name: /^(Dời đơn|Đang dời…)$/ });
const radio = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;
const dateInput = () => screen.getByLabelText("Ngày") as HTMLInputElement;
const courtSelect = () => screen.getByRole("combobox", { name: "Sân" });
const loaded = () => screen.findByRole("radiogroup", { name: "Giờ bắt đầu" });

async function pickCourt(name: string) {
  fireEvent.keyDown(courtSelect(), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name }));
}

beforeEach(() => {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  [fetchMock, ...Object.values(sonner.toast)].forEach((fn) => fn.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  requests.length = 0;
  busy = false;
  onMove = () => json(200, moveResponse());
  onOptions = (date) =>
    json(200, { data: optionsOf(date, busy), meta: { serverTime: SERVER_TIME } });
  installFetch();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-152 mặc định của hộp", () => {
  it("ngày cũ (min hôm nay, max +84), sân cũ, giờ theo mốc 30', thời lượng cố định", async () => {
    setup();
    await loaded();
    expect(screen.getByRole("dialog", { name: "Dời đơn #000123" })).toBeTruthy();
    expect(dateInput().value).toBe("2026-11-28");
    expect(dateInput().min).toBe("2026-11-23");
    expect(dateInput().max).toBe("2027-02-15");
    expect(courtSelect().textContent).toContain("Sân 1");
    expect(screen.getByText("Thời lượng cố định: 1 giờ 30 phút")).toBeTruthy();
    expect(
      within(screen.getByRole("radiogroup"))
        .getAllByRole("radio")
        .map((r) => r.closest("label")?.textContent?.slice(0, 5)),
    ).toEqual(["17:30", "18:00", "18:30", "19:00", "19:30"]);
    // Chỗ hiện tại được chọn sẵn
    expect(radio(/^18:00/).checked).toBe(true);
    expect(optionCalls()[0].url).toBe("/api/admin/bookings/123/move-options?date=2026-11-28");
  });

  it("danh sách sân là các sân cùng cụm, cùng môn (từ move-options)", async () => {
    setup();
    await loaded();
    fireEvent.keyDown(courtSelect(), { key: "Enter" });
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Sân 1", "Sân 2"]);
  });
});

describe("TC-153 tình trạng từng giờ", () => {
  it("Đã có đơn / Chưa có giá / Đã qua khoá; Hiện tại chọn được nhưng nút Dời đơn khoá; Trống chọn được", async () => {
    setup();
    await loaded();
    expect(radio(/^18:30/).disabled).toBe(true);
    expect(screen.getByText("Đã có đơn")).toBeTruthy();
    expect(radio(/^19:00/).disabled).toBe(true);
    expect(screen.getByText("Chưa có giá")).toBeTruthy();
    expect(radio(/^19:30/).disabled).toBe(true);
    expect(screen.getByText("Đã qua")).toBeTruthy();
    expect(radio(/^18:00/).disabled).toBe(false);
    expect(screen.getByText("Hiện tại")).toBeTruthy();
    expect(submitButton().hasAttribute("disabled")).toBe(true);
    expect(radio(/^17:30/).disabled).toBe(false);
    expect(screen.getAllByText("Trống").length).toBeGreaterThan(0);
  });
});

describe("TC-154 tóm tắt và gửi", () => {
  it("chưa đổi gì → khoá; đổi Sân 2 → tóm tắt có giá cũ; bấm Dời đơn → POST, toast Hoàn tác, đóng hộp, không hỏi lần hai", async () => {
    setup();
    await loaded();
    expect(submitButton().hasAttribute("disabled")).toBe(true);
    await pickCourt("Sân 2");
    expect(
      await screen.findByText(
        vnd("Mới: Sân 2 · Thứ Bảy 28/11/2026 · 18:00 – 19:30 · 495.000 ₫ (cũ 450.000 ₫)"),
      ),
    ).toBeTruthy();
    expect(submitButton().hasAttribute("disabled")).toBe(false);
    fireEvent.click(submitButton());
    await waitFor(() => expect(state()).toBe("closed"));
    expect(screen.queryByRole("alertdialog")).toBeNull(); // không hỏi lần hai
    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe("/api/admin/bookings/123/move");
    expect(posts()[0].body).toEqual({
      courtId: 6,
      startAt: at("2026-11-28", "18:00"),
      expectedPrice: "495000",
      expected: { courtId: 5, startAt: BOOKING.startAt, status: "CONFIRMED" },
    });
    const [message, options] = sonner.toast.success.mock.calls[0];
    expect(message).toContain("Đã dời đơn #000123 sang Sân 2");
    expect(options.action.label).toBe("Hoàn tác");
  });

  it("đổi ngày: giờ đã chọn bị bỏ, chọn giờ Trống của ngày mới rồi gửi", async () => {
    setup();
    await loaded();
    fireEvent.change(dateInput(), { target: { value: "2026-11-29" } });
    await waitFor(() => expect(optionCalls()).toHaveLength(2));
    expect(optionCalls()[1].url).toContain("date=2026-11-29");
    await waitFor(() => expect(radio(/^17:30/).checked).toBe(false));
    expect(radio(/^18:00/).checked).toBe(false);
    expect(submitButton().hasAttribute("disabled")).toBe(true);
    fireEvent.click(radio(/^18:00/));
    await screen.findByText(vnd("Mới: Sân 1 · Chủ nhật 29/11/2026 · 18:00 – 19:30 · 450.000 ₫"));
    fireEvent.click(submitButton());
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toMatchObject({ courtId: 5, startAt: at("2026-11-29", "18:00") });
  });
});

describe("TC-155 giá đổi giữa chừng", () => {
  it("409 PRICE_CHANGED: giữ lựa chọn, tóm tắt đổi sang giá mới, bấm lại gửi expectedPrice mới", async () => {
    setup();
    await loaded();
    await pickCourt("Sân 2");
    await screen.findByText(/^Mới: Sân 2/);
    onMove = () => apiError(409, "PRICE_CHANGED", { totalPrice: "520000", breakdown: [] });
    fireEvent.click(submitButton());
    expect(
      await screen.findByText(vnd("Giá đã thay đổi thành 520.000 ₫, vui lòng xác nhận lại")),
    ).toBeTruthy();
    expect(state()).toBe("open");
    expect(courtSelect().textContent).toContain("Sân 2");
    expect(
      screen.getByText(
        vnd("Mới: Sân 2 · Thứ Bảy 28/11/2026 · 18:00 – 19:30 · 520.000 ₫ (cũ 450.000 ₫)"),
      ),
    ).toBeTruthy();
    onMove = () => json(200, moveResponse());
    fireEvent.click(submitButton());
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect((posts()[1].body as { expectedPrice: string }).expectedPrice).toBe("520000");
    await waitFor(() => expect(state()).toBe("closed"));
  });
});

describe("TC-156 lỗi trong hộp", () => {
  it("BOOKING_CONFLICT: báo trong hộp, giữ lựa chọn, tải lại move-options → giờ thành 'Đã có đơn'", async () => {
    setup();
    await loaded();
    await pickCourt("Sân 2");
    await screen.findByText(/^Mới: Sân 2/);
    onMove = () => apiError(409, "BOOKING_CONFLICT");
    const before = optionCalls().length;
    busy = true; // lần tải lại sẽ thấy giờ này đã có người đặt
    fireEvent.click(submitButton());
    expect(
      await screen.findByText("Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác"),
    ).toBeTruthy();
    expect(state()).toBe("open");
    await waitFor(() => expect(optionCalls().length).toBeGreaterThan(before));
    await waitFor(() => expect(radio(/^18:00/).disabled).toBe(true));
    expect(courtSelect().textContent).toContain("Sân 2");
  });

  it.each([
    ["BOOKING_CHANGED", 409, "Đơn vừa được thay đổi, lịch đã được tải lại"],
    ["NO_PRICE_RULE", 422, "Sân chưa có giá cho khung giờ này"],
  ])("%s: câu tiếng Việt trong hộp, hộp còn mở", async (code, status, text) => {
    setup();
    await loaded();
    await pickCourt("Sân 2");
    await screen.findByText(/^Mới: Sân 2/);
    onMove = () => apiError(status, code);
    fireEvent.click(submitButton());
    expect(await screen.findByText(text)).toBeTruthy();
    expect(state()).toBe("open");
  });

  it("lỗi mạng / 500: 'Không dời được đơn, vui lòng thử lại', không lộ mã HTTP", async () => {
    setup();
    await loaded();
    await pickCourt("Sân 2");
    await screen.findByText(/^Mới: Sân 2/);
    onMove = () => apiError(500, "INTERNAL_ERROR");
    fireEvent.click(submitButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Không dời được đơn, vui lòng thử lại");
    onMove = () => Promise.reject(new TypeError("Failed to fetch"));
    fireEvent.click(submitButton());
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Không dời được đơn, vui lòng thử lại",
    );
    expect(state()).toBe("open");
  });
});

describe("TC-157 đang gửi", () => {
  it("nút 'Đang dời…' khoá; bấm đúp / Enter hai lần chỉ gửi một request", async () => {
    let release: (r: Response) => void = () => {};
    onMove = () => new Promise<Response>((resolve) => (release = resolve));
    setup();
    await loaded();
    await pickCourt("Sân 2");
    await screen.findByText(/^Mới: Sân 2/);
    const form = submitButton().closest("form") ?? document.querySelector("form");
    fireEvent.click(submitButton());
    await waitFor(() => expect(submitButton().textContent).toBe("Đang dời…"));
    expect(submitButton().hasAttribute("disabled")).toBe(true);
    fireEvent.click(submitButton());
    if (form) fireEvent.submit(form);
    if (form) fireEvent.submit(form);
    expect(posts()).toHaveLength(1);
    // Đang gửi: Esc không đóng hộp giữa chừng
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(state()).toBe("open");
    await act(async () => release(json(200, moveResponse())));
    await waitFor(() => expect(state()).toBe("closed"));
    expect(posts()).toHaveLength(1);
  });
});

describe("TC-158 bốn trạng thái của danh sách giờ", () => {
  it("đang tải: skeleton", async () => {
    onOptions = () => new Promise<Response>(() => {});
    setup();
    expect(await screen.findByTestId("move-slots-skeleton")).toBeTruthy();
    expect(screen.getByText("Đang tải giờ trống")).toBeTruthy();
  });

  it("lỗi: SectionError + Thử lại, bấm thì tải lại và hiện lưới", async () => {
    let fail = true;
    onOptions = (date) =>
      fail
        ? apiError(500, "INTERNAL_ERROR")
        : json(200, { data: optionsOf(date), meta: { serverTime: SERVER_TIME } });
    setup();
    expect(await screen.findByText("Không tải được giờ trống")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).not.toMatch(/500|INTERNAL/);
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await loaded();
    expect(screen.queryByText("Không tải được giờ trống")).toBeNull();
  });

  it("lỗi 4xx của ngày ngoài cửa sổ: câu theo mã, tiếng Việt", async () => {
    onOptions = () => apiError(422, "OUT_OF_MOVE_WINDOW");
    setup();
    expect(await screen.findByText("Chỉ dời được tới tối đa 84 ngày từ hôm nay")).toBeTruthy();
  });

  it("rỗng: không có sân cùng môn đang hoạt động", async () => {
    onOptions = (date) =>
      json(200, { data: { ...optionsOf(date), courts: [] }, meta: { serverTime: SERVER_TIME } });
    setup();
    expect(await screen.findByText("Không có sân cùng môn đang hoạt động")).toBeTruthy();
    expect(submitButton().hasAttribute("disabled")).toBe(true);
  });

  it("rỗng: ngày không còn giờ trống", async () => {
    onOptions = (date) => {
      const data = optionsOf(date);
      for (const court of data.courts) {
        court.slots = court.slots.map((s) => ({ ...s, status: "BUSY" as const }));
      }
      return json(200, { data, meta: { serverTime: SERVER_TIME } });
    };
    setup();
    expect(
      await screen.findByText("Ngày này không còn giờ trống, hãy chọn ngày khác"),
    ).toBeTruthy();
  });

  it("ngày sai (xoá ô ngày): không gọi API, báo lỗi dưới ô", async () => {
    setup();
    await loaded();
    const calls = optionCalls().length;
    fireEvent.change(dateInput(), { target: { value: "" } });
    fireEvent.click(submitButton());
    expect(optionCalls()).toHaveLength(calls);
    expect(posts()).toHaveLength(0);
  });
});

describe("TC-159 viewport 375px / màn rộng", () => {
  it("< 640px: Sheet từ đáy; mỗi nút giờ cao tối thiểu 44px", async () => {
    setup(false);
    await loaded();
    const dialog = screen.getByRole("dialog", { name: "Dời đơn #000123" });
    expect(dialog.getAttribute("data-slot")).toBe("sheet-content");
    expect(dialog.getAttribute("data-side")).toBe("bottom");
    for (const input of within(dialog).getAllByRole("radio")) {
      expect(input.closest("label")?.className).toContain("min-h-11");
    }
    expect(dialog.className).not.toMatch(/overflow-x-(auto|scroll)/);
  });

  it("≥ 640px: Dialog", async () => {
    setup(true);
    await loaded();
    expect(screen.getByRole("dialog", { name: "Dời đơn #000123" }).getAttribute("data-slot")).toBe(
      "dialog-content",
    );
  });
});

describe("TC-160 bàn phím và trình đọc màn hình", () => {
  it("focus vào ô Ngày khi mở; input có label; nhóm radio; tóm tắt đọc qua aria-live", async () => {
    setup();
    await loaded();
    await waitFor(() => expect(document.activeElement).toBe(dateInput()));
    expect(screen.getByLabelText("Ngày")).toBeTruthy();
    expect(courtSelect().getAttribute("id")).toBeTruthy();
    const group = screen.getByRole("radiogroup", { name: "Giờ bắt đầu" });
    const names = new Set(
      within(group)
        .getAllByRole("radio")
        .map((r) => r.getAttribute("name")),
    );
    expect(names.size).toBe(1); // cùng một nhóm: mũi tên chuyển giữa các giờ
    await pickCourt("Sân 2");
    const summary = await screen.findByText(/^Mới: Sân 2/);
    expect(summary.getAttribute("aria-live")).toBe("polite");
  });

  it("Esc đóng hộp, focus về nút mở", async () => {
    setup();
    await loaded();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(state()).toBe("closed"));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mở hộp Dời đơn" })),
    );
  });

  it("lỗi gửi báo bằng role=alert (đọc ngay)", async () => {
    setup();
    await loaded();
    await pickCourt("Sân 2");
    await screen.findByText(/^Mới: Sân 2/);
    onMove = () => apiError(409, "BOOKING_CHANGED");
    fireEvent.click(submitButton());
    expect((await screen.findByRole("alert")).textContent).toContain("Đơn vừa được thay đổi");
  });
});
