// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { venueAvailabilityKey } from "@/features/browse/api";
import { recurringPreviewKey } from "./api";
import { makePreview, makeRecurringView, sessionEnd, sessionStart } from "./test-fixtures";
import { useRecurringBooking } from "./use-recurring-booking";

// recurring TC-104, TC-105, TC-107 (design 4.3, 4.4): khoá nút theo xem trước, body gửi đi, phản ứng
// theo mã lỗi. Gọi API thật qua fetch giả.

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

/** GET xem trước trả `preview()`; POST trả `post()`. */
function routeApi(preview: () => Response, post?: () => Response) {
  fetchMock.mockImplementation(async (input, init) => {
    if (init?.method === "POST" && post) return post();
    expect(String(input)).toContain("/api/recurring-bookings/preview?");
    return preview();
  });
}

const postCalls = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const previewCalls = () => fetchMock.mock.calls.filter(([, init]) => init?.method !== "POST");

function setup(overrides: { active?: boolean; start?: string | null } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const setSel = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    () =>
      useRecurringBooking({
        active: overrides.active ?? true,
        courtId: 5,
        // Ngày trong cửa sổ 14 ngày của đồng hồ giả
        date: "2026-11-17",
        start: overrides.start === undefined ? "18:00" : overrides.start,
        duration: 90,
        weeks: 8,
        waitingForGrid: false,
        slug: "sao-mai",
        contextCourtId: 5,
        setSel,
      }),
    { wrapper },
  );
  return { ...view, client, invalidate, setSel };
}

const EXPECTED_BODY = {
  courtId: 5,
  startAt: sessionStart(1),
  endAt: sessionEnd(1),
  weeks: 8,
  expectedTotal: "3600000",
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-15T11:00:00.000Z"));
  fetchMock.mockReset();
  push.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function readyHook(post?: () => Response) {
  routeApi(() => json(200, { data: makePreview() }), post);
  const hook = setup();
  await waitFor(() => expect(hook.result.current.request).not.toBeNull());
  return hook;
}

describe("useRecurringBooking", () => {
  it("Một lần / chưa chọn giờ: không gọi xem trước", async () => {
    setup({ active: false });
    setup({ start: null });
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("xem trước đúng tham số; hợp lệ → request có expectedTotal", async () => {
    const { result } = await readyHook();
    expect(result.current.request).toEqual(EXPECTED_BODY);
    const url = new URL(String(previewCalls()[0][0]), "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      courtId: "5",
      startAt: sessionStart(1),
      endAt: sessionEnd(1),
      weeks: "8",
    });
  });

  it("có buổi trùng → request null (nút khoá)", async () => {
    routeApi(() => json(200, { data: makePreview(8, { 4: "BOOKED" }) }));
    const { result } = setup();
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    await waitFor(() => expect(previewCalls()).toHaveLength(1));
    expect(result.current.request).toBeNull();
  });

  it("xem trước 401 → /login, giữ skeleton", async () => {
    routeApi(() => apiError(401, "SESSION_EXPIRED"));
    const { result } = setup();
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(push.mock.calls[0][0]).toMatch(/^\/login\?next=/);
    expect(result.current.state.kind).toBe("loading");
  });

  it("201: gửi đúng body, có kết quả, tải lại xem trước + lưới cả cụm + đơn của tôi", async () => {
    const recurring = makeRecurringView();
    const { result, invalidate } = await readyHook(() => json(201, { data: recurring }));
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.result).toEqual({ recurring, already: false });
    expect(JSON.parse(String(postCalls()[0][1]?.body))).toEqual(EXPECTED_BODY);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["booking", "recurring-preview"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: venueAvailabilityKey("sao-mai") });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["my-bookings"] });
  });

  it("gọi submit 2 lần liên tiếp → 1 request", async () => {
    const { result } = await readyHook(() => json(201, { data: makeRecurringView() }));
    act(() => {
      result.current.submit(EXPECTED_BODY);
      result.current.submit(EXPECTED_BODY);
    });
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(postCalls()).toHaveLength(1);
  });

  it("ALREADY_BOOKED kèm chuỗi → màn kết quả", async () => {
    const recurring = makeRecurringView();
    const { result } = await readyHook(() => apiError(409, "ALREADY_BOOKED", { recurring }));
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.result?.already).toBe(true));
    expect(result.current.result?.recurring.id).toBe(12);
  });

  it("BOOKING_CONFLICT: báo lỗi, tải lại xem trước, giữ giờ đã chọn", async () => {
    const { result, setSel } = await readyHook(() =>
      apiError(409, "BOOKING_CONFLICT", { conflictDates: ["2026-12-01"] }),
    );
    const before = previewCalls().length;
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.submitError).not.toBeNull());
    await waitFor(() => expect(previewCalls().length).toBeGreaterThan(before));
    expect(setSel).not.toHaveBeenCalled();
  });

  it("PRICE_CHANGED: nút Xác nhận với giá mới, gửi lại bằng tổng mới", async () => {
    let total = 8;
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method === "POST") {
        total = 9; // từ đây xem trước trả giá mới
        return apiError(409, "PRICE_CHANGED", { totalPrice: "4050000" });
      }
      const preview = makePreview();
      return json(200, {
        data: { ...preview, totalPrice: total === 8 ? preview.totalPrice : "4050000" },
      });
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.request).not.toBeNull());
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.mode).toBe("price-changed"));
    expect(result.current.oldTotal).toBe("3600000");
    await waitFor(() => expect(result.current.request?.expectedTotal).toBe("4050000"));
  });

  it("RECURRING_LIMIT_REACHED: khoá nút, đổi lựa chọn vẫn giữ câu báo", async () => {
    const { result } = await readyHook(() => apiError(422, "RECURRING_LIMIT_REACHED"));
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.limitReached).toBe(true));
    act(() => result.current.clearFeedback());
    expect(result.current.submitError).not.toBeNull();
  });

  it("OUT_OF_BOOKING_WINDOW: về hôm nay, bỏ giờ", async () => {
    const { result, setSel } = await readyHook(() => apiError(422, "OUT_OF_BOOKING_WINDOW"));
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(setSel).toHaveBeenCalledTimes(1));
    const updater = setSel.mock.calls[0][0] as (s: object) => object;
    expect(updater({ date: "2026-11-17", start: "18:00" })).toEqual({
      date: "2026-11-15",
      start: null,
    });
  });

  it("lỗi mạng khi gửi: giữ lựa chọn, gửi lại được", async () => {
    let attempt = 0;
    const { result, setSel } = await readyHook(() => {
      attempt += 1;
      if (attempt === 1) throw new TypeError("Failed to fetch");
      return json(201, { data: makeRecurringView() });
    });
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.submitError).not.toBeNull());
    expect(setSel).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.pending).toBe(false));
    act(() => result.current.submit(EXPECTED_BODY));
    await waitFor(() => expect(result.current.result).not.toBeNull());
  });

  it("key xem trước theo đúng design", () => {
    expect(recurringPreviewKey({ courtId: 5, startAt: "a", endAt: "b", weeks: 8 })).toEqual([
      "booking",
      "recurring-preview",
      5,
      "a",
      "b",
      8,
    ]);
  });
});
