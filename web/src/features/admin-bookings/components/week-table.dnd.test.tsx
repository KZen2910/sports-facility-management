// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminCalendarKey, useAdminCalendar } from "../api";
import { SERVER_TIME, calBooking, calCourt, calendarResponse, moveResponse } from "../fixtures";
import { moveBlock, targetStartAt } from "../move";
import type { AdminCalendar } from "../types";
import { WeekTable } from "./week-table";

// admin-calendar-dnd TC-137..TC-150 (AC-01.1..AC-01.8, AC-02.4, BR-15): bảng tuần có kéo thả. Như
// tasks/board-columns.test.tsx, jsdom không kéo được bằng chuột nên bắt props của DndContext rồi gọi
// thẳng onDragStart / onDragEnd; luồng thả (lạc quan → move-options → xác nhận → POST) chạy thật.

type DndCore = typeof import("@dnd-kit/core");
type DndProps = ComponentProps<DndCore["DndContext"]>;
type OverlayProps = ComponentProps<DndCore["DragOverlay"]>;
const dnd = vi.hoisted(() => ({
  props: null as DndProps | null,
  overlay: null as OverlayProps | null,
  useSensor: vi.fn(),
}));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<DndCore>();
  dnd.useSensor.mockImplementation(actual.useSensor);
  const DndContext = (props: DndProps) => {
    Object.assign(dnd, { props });
    return <actual.DndContext {...props} />;
  };
  const DragOverlay = (props: OverlayProps) => {
    Object.assign(dnd, { overlay: props });
    return <actual.DragOverlay {...props} />;
  };
  return { ...actual, useSensor: dnd.useSensor, DndContext, DragOverlay };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "server", details } });

const NOW = Date.parse(SERVER_TIME); // Thứ Hai 23/11/2026 09:00 VN
const WEDNESDAY = Date.parse("2026-11-25T02:00:00.000Z");
const KEY = adminCalendarKey(2, "2026-11-23");
const MON_18 = "2026-11-23T11:00:00.000Z";
const FRI_18 = "2026-11-27T11:00:00.000Z";
const endOf = (startAt: string) => new Date(Date.parse(startAt) + 90 * 60_000).toISOString();

const b201 = calBooking({ id: 201, startAt: MON_18, endAt: endOf(MON_18) });
const b202 = calBooking({
  id: 202,
  startAt: "2026-11-25T11:00:00.000Z",
  endAt: endOf("2026-11-25T11:00:00.000Z"),
  status: "CHECKED_IN",
  canMove: false,
});
const b203 = calBooking({ id: 203, startAt: FRI_18, endAt: endOf(FRI_18), totalPrice: "270000" });
const b204 = calBooking({
  id: 204,
  startAt: "2026-11-28T11:00:00.000Z",
  endAt: endOf("2026-11-28T11:00:00.000Z"),
  recurring: { index: 2, weeks: 8 },
  moved: true,
});

const baseCalendar = (): AdminCalendar =>
  calendarResponse({
    courts: [
      calCourt({ id: 5, name: "Sân 1" }, [b201, b202, b203, b204]),
      calCourt({ id: 6, name: "Sân 2" }, []),
      calCourt({ id: 7, name: "Sân tennis", sport: { id: 3, name: "Tennis" } }, []),
    ],
  }).data;

// --- Máy chủ giả -----------------------------------------------------------------------------
const fetchMock = vi.fn<typeof fetch>();
const requests: Array<{ url: string; method: string; body: unknown }> = [];
let server: AdminCalendar;
let optionsPrice: string | null = "270000";
let optionsStatus: "FREE" | "BUSY" | "PAST" = "FREE";
let onMove: () => Response | Promise<Response> = () => json(200, moveResponse());

const posts = () => requests.filter((r) => r.method === "POST");
const optionCalls = () => requests.filter((r) => r.url.includes("move-options"));

function installFetch() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    requests.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith("/api/admin/calendar")) {
      return json(200, { data: server, meta: { serverTime: SERVER_TIME } });
    }
    if (url.includes("/move-options")) {
      const id = Number(/bookings\/(\d+)\//.exec(url)?.[1]);
      const params = new URL(url, "http://x").searchParams;
      const date = params.get("date") ?? "";
      const courtId = Number(params.get("courtId"));
      const booking = server.courts.flatMap((c) => c.bookings).find((b) => b.id === id);
      const startAt = booking ? targetStartAt(booking, date) : "";
      return json(200, {
        data: {
          booking: {
            id,
            courtId: 5,
            startAt: booking?.startAt,
            endAt: booking?.endAt,
            durationMinutes: 90,
            totalPrice: booking?.totalPrice,
          },
          date,
          openTime: "06:00",
          closeTime: "23:00",
          slotMinutes: 30,
          courts: [
            {
              id: courtId,
              name: "Sân",
              slots: [{ startAt, status: optionsStatus, totalPrice: optionsPrice }],
            },
          ],
        },
        meta: { serverTime: SERVER_TIME },
      });
    }
    if (url.endsWith("/move")) {
      const response = await onMove();
      if (response.ok) {
        // Máy chủ ghi lại chỗ mới: lần tải lại lịch thấy khối ở ô mới
        const body = JSON.parse(String(init?.body)) as { courtId: number; startAt: string };
        const id = Number(/bookings\/(\d+)\/move/.exec(url)?.[1]);
        server = moveBlock(server, id, {
          courtId: body.courtId,
          startAt: body.startAt,
          endAt: endOf(body.startAt),
        });
      }
      return response;
    }
    return json(404, { error: { code: "NOT_FOUND", message: "x" } });
  });
}

function Harness({
  now = NOW,
  onOpen = () => {},
}: {
  now?: number;
  onOpen?: (id: number) => void;
}) {
  const query = useAdminCalendar(2, "2026-11-23");
  if (!query.data) return <p>loading</p>;
  return (
    <WeekTable
      calendar={query.data.data}
      today="2026-11-23"
      onOpen={onOpen}
      calendarKey={KEY}
      now={now}
    />
  );
}

let client: QueryClient;
function setup(props: ComponentProps<typeof Harness> = {}) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Harness {...props} />
    </QueryClientProvider>,
  );
}

const cell = (courtId: number, day: string) =>
  document.querySelector<HTMLElement>(`[data-cell="cell:${courtId}:${day}"]`) as HTMLElement;
const block = (id: number) =>
  document.querySelector<HTMLElement>(`button[data-booking-id="${id}"]`) as HTMLElement;
const idsIn = (courtId: number, day: string) =>
  Array.from(cell(courtId, day).querySelectorAll("button[data-booking-id]")).map((b) =>
    b.getAttribute("data-booking-id"),
  );
const ready = () => screen.findByTestId("week-table");

/** Nhấc khối rồi thả vào ô (sân, ngày): gọi thẳng handler của DndContext. */
async function drop(bookingId: number, courtId: number, day: string) {
  await act(async () => {
    dnd.props?.onDragStart?.({ active: { id: `booking:${bookingId}` } } as never);
  });
  await act(async () => {
    dnd.props?.onDragEnd?.({
      active: { id: `booking:${bookingId}` },
      over: { id: `cell:${courtId}:${day}` },
    } as never);
  });
}

const lastToast = (kind: "success" | "error") => {
  const calls = sonner.toast[kind].mock.calls;
  return calls[calls.length - 1];
};

beforeEach(() => {
  [fetchMock, dnd.useSensor, ...Object.values(sonner.toast)].forEach((fn) => fn.mockClear());
  sonner.toast.success.mockReturnValue("toast-1");
  requests.length = 0;
  server = baseCalendar();
  optionsPrice = "270000";
  optionsStatus = "FREE";
  onMove = () => json(200, moveResponse());
  dnd.props = null;
  dnd.overlay = null;
  installFetch();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-137 thả ra ngoài / đúng ô cũ", () => {
  it("over = null: không gọi move-options, không POST", async () => {
    setup();
    await ready();
    const before = requests.length;
    await act(async () => {
      dnd.props?.onDragStart?.({ active: { id: "booking:201" } } as never);
      dnd.props?.onDragEnd?.({ active: { id: "booking:201" }, over: null } as never);
    });
    expect(requests).toHaveLength(before);
    expect(idsIn(5, "2026-11-23")).toContain("201");
  });

  it("over = ô cũ: không làm gì, khối ở chỗ cũ", async () => {
    setup();
    await ready();
    const before = requests.length;
    await drop(201, 5, "2026-11-23");
    expect(requests).toHaveLength(before);
    expect(idsIn(5, "2026-11-23")).toContain("201");
  });
});

describe("TC-138 ô hợp lệ / ô cấm", () => {
  it("ô khác môn, ngày đã qua, đúng ô cũ → cursor-not-allowed; ô hợp lệ thì không", async () => {
    setup({ now: WEDNESDAY });
    await ready();
    await act(async () => {
      dnd.props?.onDragStart?.({ active: { id: "booking:203" } } as never);
    });
    const forbidden = [
      cell(7, "2026-11-27"), // sân khác môn
      cell(6, "2026-11-23"), // ngày đã qua
      cell(6, "2026-11-24"),
      cell(5, "2026-11-27"), // đúng ô cũ
    ];
    for (const td of forbidden) expect(td.className).toContain("cursor-not-allowed");
    for (const td of [cell(6, "2026-11-27"), cell(5, "2026-11-26"), cell(6, "2026-11-29")]) {
      expect(td.className).not.toContain("cursor-not-allowed");
    }
    // Thả xong: bỏ dấu ô cấm
    await act(async () => {
      dnd.props?.onDragCancel?.({ active: { id: "booking:203" } } as never);
    });
    expect(cell(7, "2026-11-27").className).not.toContain("cursor-not-allowed");
  });

  it("khối đang kéo mờ đi và có bản sao DragOverlay", async () => {
    setup();
    await ready();
    await act(async () => {
      dnd.props?.onDragStart?.({ active: { id: "booking:201" } } as never);
    });
    expect(block(201).className).toContain("opacity-50");
    expect(document.querySelectorAll('[data-booking-id="201"]')).toHaveLength(1);
    expect(dnd.overlay?.children).toBeTruthy();
  });
});

describe("TC-139 giá bằng giá cũ", () => {
  it("gửi ngay, không hộp xác nhận; thành công → khối ở ô mới + toast có Hoàn tác", async () => {
    setup();
    await ready();
    await drop(201, 6, "2026-11-26");
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(optionCalls()[0].url).toBe(
      "/api/admin/bookings/201/move-options?date=2026-11-26&courtId=6",
    );
    expect(posts()[0].url).toBe("/api/admin/bookings/201/move");
    expect(posts()[0].body).toEqual({
      courtId: 6,
      startAt: targetStartAt(b201, "2026-11-26"),
      expectedPrice: "270000",
      expected: { courtId: 5, startAt: MON_18, status: "CONFIRMED" },
    });
    await waitFor(() => expect(sonner.toast.success).toHaveBeenCalled());
    const [message, options] = lastToast("success");
    expect(message).toContain("Đã dời đơn");
    expect(options.action.label).toBe("Hoàn tác");
    // Lịch tải lại (invalidate) → khối nằm ở ô mới, không còn ở ô cũ
    await waitFor(() => expect(idsIn(6, "2026-11-26")).toEqual(["201"]));
    expect(idsIn(5, "2026-11-23")).not.toContain("201");
  });
});

describe("TC-140 giá khác → hộp xác nhận", () => {
  beforeEach(() => {
    optionsPrice = "300000";
  });

  it("hiện giờ cũ → mới, sân cũ → mới, giá cũ → mới; Thôi → về chỗ cũ, không POST", async () => {
    setup();
    await ready();
    await drop(201, 6, "2026-11-28");
    const dialog = await screen.findByRole("alertdialog", { name: "Dời đơn #000201?" });
    expect(dialog.textContent).toContain("Sân 1, Thứ Hai 23/11/2026 18:00 – 19:30");
    expect(dialog.textContent).toContain("Sân 2, Thứ Bảy 28/11/2026 18:00 – 19:30");
    expect(dialog.textContent).toContain("Giá: 270.000 ₫ → 300.000 ₫");
    // Trong lúc hỏi, khối đã ở ô mới (lạc quan)
    expect(idsIn(6, "2026-11-28")).toEqual(["201"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Thôi" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(posts()).toHaveLength(0);
    await waitFor(() => expect(idsIn(5, "2026-11-23")).toContain("201"));
    expect(idsIn(6, "2026-11-28")).toEqual([]);
  });

  it("Esc cũng là Thôi", async () => {
    setup();
    await ready();
    await drop(201, 6, "2026-11-28");
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(posts()).toHaveLength(0);
    await waitFor(() => expect(idsIn(5, "2026-11-23")).toContain("201"));
  });

  it("Dời đơn → POST với expectedPrice = giá mới", async () => {
    setup();
    await ready();
    await drop(201, 6, "2026-11-28");
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Dời đơn" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect((posts()[0].body as { expectedPrice: string }).expectedPrice).toBe("300000");
    await waitFor(() => expect(sonner.toast.success).toHaveBeenCalled());
  });
});

describe("TC-141 / TC-142 báo ngay, không POST", () => {
  it("TC-141 slot đích BUSY: 'Khung giờ mới đã có đơn khác…', khối về chỗ cũ", async () => {
    optionsStatus = "BUSY";
    setup();
    await ready();
    await drop(201, 6, "2026-11-26");
    await waitFor(() => expect(sonner.toast.error).toHaveBeenCalled());
    expect(lastToast("error")[0]).toBe("Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác");
    expect(posts()).toHaveLength(0);
    await waitFor(() => expect(idsIn(5, "2026-11-23")).toContain("201"));
    expect(idsIn(6, "2026-11-26")).toEqual([]);
  });

  it("TC-142 totalPrice null: 'Sân chưa có giá cho khung giờ này'", async () => {
    optionsPrice = null;
    setup();
    await ready();
    await drop(201, 6, "2026-11-26");
    await waitFor(() => expect(sonner.toast.error).toHaveBeenCalled());
    expect(lastToast("error")[0]).toBe("Sân chưa có giá cho khung giờ này");
    expect(posts()).toHaveLength(0);
    await waitFor(() => expect(idsIn(5, "2026-11-23")).toContain("201"));
  });
});

describe("TC-143 lỗi khi gửi: khôi phục + toast theo mã", () => {
  const CASES: Array<[string, () => Response | Promise<Response>, string, boolean]> = [
    [
      "BOOKING_CONFLICT",
      () => apiError(409, "BOOKING_CONFLICT"),
      "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác",
      true,
    ],
    [
      "BOOKING_CHANGED",
      () => apiError(409, "BOOKING_CHANGED"),
      "Đơn vừa được thay đổi, lịch đã được tải lại",
      true,
    ],
    [
      "OUTSIDE_OPENING_HOURS",
      () =>
        json(422, {
          error: {
            code: "OUTSIDE_OPENING_HOURS",
            message: "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 22:00)",
          },
        }),
      "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 22:00)",
      false,
    ],
    [
      "COURT_UNAVAILABLE",
      () => apiError(422, "COURT_UNAVAILABLE"),
      "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
      false,
    ],
    [
      "SPORT_MISMATCH",
      () => apiError(422, "SPORT_MISMATCH"),
      "Chỉ dời được sang sân cùng môn",
      false,
    ],
    ["PAST_TIME", () => apiError(422, "PAST_TIME"), "Không thể dời sang khung giờ đã qua", false],
    [
      "TOO_MANY_REQUESTS",
      () => apiError(429, "TOO_MANY_REQUESTS"),
      "Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
      false,
    ],
    ["500", () => apiError(500, "INTERNAL_ERROR"), "Không dời được đơn, vui lòng thử lại", false],
    [
      "lỗi mạng",
      () => Promise.reject(new TypeError("Failed to fetch")),
      "Không dời được đơn, vui lòng thử lại",
      false,
    ],
  ];

  it.each(CASES)("%s", async (_name, response, message, reloads) => {
    onMove = response;
    setup();
    await ready();
    const calendarGets = () =>
      requests.filter((r) => r.url.startsWith("/api/admin/calendar")).length;
    const before = calendarGets();
    await drop(201, 6, "2026-11-26");
    await waitFor(() => expect(sonner.toast.error).toHaveBeenCalled());
    expect(lastToast("error")[0]).toBe(message);
    expect(String(lastToast("error")[0])).not.toMatch(/\b(409|422|429|500)\b|INTERNAL|CONFLICT/);
    // Khối về chỗ cũ
    await waitFor(() => expect(idsIn(5, "2026-11-23")).toContain("201"));
    expect(idsIn(6, "2026-11-26")).toEqual([]);
    // BOOKING_CHANGED / BOOKING_CONFLICT: thêm tải lại lịch
    if (reloads) await waitFor(() => expect(calendarGets()).toBeGreaterThan(before));
    else expect(calendarGets()).toBe(before);
  });
});

describe("TC-144 đang gửi", () => {
  it("khối ở ô mới với 'Đang dời…', không kéo được; xong thì bỏ nhãn", async () => {
    let release: (r: Response) => void = () => {};
    onMove = () => new Promise<Response>((resolve) => (release = resolve));
    setup();
    await ready();
    await drop(201, 6, "2026-11-26");
    await waitFor(() => expect(posts()).toHaveLength(1));
    const moving = block(201);
    expect(cell(6, "2026-11-26").contains(moving)).toBe(true);
    expect(within(moving).getByText("Đang dời…")).toBeTruthy();
    expect(moving.getAttribute("aria-busy")).toBe("true");
    expect(moving.hasAttribute("aria-roledescription")).toBe(false); // không kéo được nữa
    // Thả lần nữa khi đang dời: bỏ qua
    await drop(201, 5, "2026-11-24");
    expect(posts()).toHaveLength(1);
    await act(async () => release(json(200, moveResponse())));
    await waitFor(() => expect(within(block(201)).queryByText("Đang dời…")).toBeNull());
  });
});

describe("TC-145 khối không dời được", () => {
  it("canMove=false: không tay kéo, không roledescription; vẫn bấm mở chi tiết", async () => {
    const onOpen = vi.fn();
    setup({ onOpen });
    await ready();
    expect(block(202).hasAttribute("aria-roledescription")).toBe(false);
    expect(block(202).querySelector("svg.lucide-grip-vertical")).toBeNull();
    expect(block(201).getAttribute("aria-roledescription")).toBe("đơn kéo được");
    expect(block(201).querySelector("svg.lucide-grip-vertical")).not.toBeNull();
    expect(block(202).className).not.toContain("cursor-grab");
    fireEvent.click(block(202));
    expect(onOpen).toHaveBeenCalledWith(202);
  });
});

describe("TC-146 cảm biến", () => {
  it("chỉ MouseSensor { distance: 5 }; không TouchSensor / KeyboardSensor; bấm không kéo vẫn mở chi tiết", async () => {
    const actual = await vi.importActual<DndCore>("@dnd-kit/core");
    const onOpen = vi.fn();
    setup({ onOpen });
    await ready();
    const sensors = dnd.useSensor.mock.calls.map(([sensor]) => sensor);
    expect(new Set(sensors)).toEqual(new Set([actual.MouseSensor]));
    expect(sensors).not.toContain(actual.TouchSensor);
    expect(sensors).not.toContain(actual.KeyboardSensor);
    expect(dnd.useSensor.mock.calls[0][1]).toEqual({ activationConstraint: { distance: 5 } });
    fireEvent.mouseDown(block(201), { clientX: 10, clientY: 10, button: 0 });
    fireEvent.mouseUp(block(201), { clientX: 12, clientY: 12 }); // < 5px
    fireEvent.click(block(201));
    expect(onOpen).toHaveBeenCalledWith(201);
    expect(posts()).toHaveLength(0);
  });
});

describe("TC-148 trợ năng", () => {
  it("khối kéo được có roledescription, aria-describedby → câu hướng dẫn tiếng Việt", async () => {
    setup();
    await ready();
    const describedBy = block(201).getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)?.textContent).toBe(
      "Nhấn Enter để mở chi tiết, dùng nút Dời đơn để đổi sân hoặc giờ",
    );
  });

  it("announcements tiếng Việt; vùng aria-live=polite báo kết quả", async () => {
    setup();
    await ready();
    const a = dnd.props?.accessibility?.announcements;
    expect(a?.onDragStart?.({ active: { id: "booking:201" } } as never)).toBe(
      "Đã nhấc đơn #000201",
    );
    expect(
      a?.onDragOver?.({
        active: { id: "booking:201" },
        over: { id: "cell:6:2026-11-26" },
      } as never),
    ).toBe("đơn #000201 đang ở trên Sân 2, T5 26/11");
    expect(
      a?.onDragEnd?.({ active: { id: "booking:201" }, over: { id: "cell:6:2026-11-26" } } as never),
    ).toBe("Đã thả đơn #000201 vào Sân 2, T5 26/11");
    expect(a?.onDragEnd?.({ active: { id: "booking:201" }, over: null } as never)).toBe(
      "Đã huỷ kéo, đơn #000201 về chỗ cũ",
    );
    const live = screen.getByTestId("move-live");
    expect(live.getAttribute("aria-live")).toBe("polite");
    optionsStatus = "BUSY";
    await drop(201, 6, "2026-11-26");
    await waitFor(() =>
      expect(live.textContent).toBe("Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác"),
    );
  });
});

describe("TC-149 prefers-reduced-motion", () => {
  it("bật: dropAnimation = null; tắt: mặc định", async () => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query.includes("prefers-reduced-motion"),
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    const view = setup();
    await ready();
    expect(dnd.overlay?.dropAnimation).toBeNull();
    view.unmount();
    vi.stubGlobal(
      "matchMedia",
      () =>
        ({
          matches: false,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    setup();
    await ready();
    expect(dnd.overlay?.dropAnimation).toBeUndefined();
  });
});

describe("TC-150 nhãn Đã dời", () => {
  it("buổi định kỳ đã dời: 'Định kỳ 2/8' + 'Đã dời'; đơn thường không có", async () => {
    setup();
    await ready();
    const moved = block(204);
    expect(within(moved).getByText("Đã dời")).toBeTruthy();
    expect(within(moved).getByText("Định kỳ 2/8")).toBeTruthy();
    expect(within(block(201)).queryByText("Đã dời")).toBeNull();
    expect(within(block(201)).queryByText(/Định kỳ/)).toBeNull();
  });
});
