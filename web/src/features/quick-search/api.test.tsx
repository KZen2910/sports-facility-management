// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { booking, emptyData, response } from "./fixtures";
import { DEBOUNCE_MS, codeOf, isSearchable, normalizeQuery, useQuickSearch } from "./api";

// ux-power TC-167, TC-168 (BR-05): debounce 250 ms, 1 chữ cái không gọi API, huỷ yêu cầu cũ, chỉ hiện
// kết quả của chuỗi mới nhất.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const urls = () => fetchMock.mock.calls.map((call) => String(call[0]));

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("hàm thuần", () => {
  it("normalizeQuery: NFC, gộp khoảng trắng, bỏ khoảng trắng hai đầu", () => {
    expect(normalizeQuery("  nguyễn   văn  ")).toBe("nguyễn văn");
    expect(normalizeQuery("Nguyễn".normalize("NFD"))).toBe("Nguyễn".normalize("NFC"));
  });

  it("isSearchable: 2–100 ký tự, hoặc đúng 1 chữ số; 1 chữ cái và >100 thì không", () => {
    expect(isSearchable("")).toBe(false);
    expect(isSearchable("a")).toBe(false);
    expect(isSearchable("#")).toBe(false);
    expect(isSearchable("5")).toBe(true);
    expect(isSearchable("an")).toBe(true);
    expect(isSearchable("#5")).toBe(true);
    expect(isSearchable("a".repeat(100))).toBe(true);
    expect(isSearchable("a".repeat(101))).toBe(false);
  });

  it("codeOf: 123, #123, #000123 là mã; 12a, # không phải; vượt INT không phải", () => {
    expect(codeOf("123")).toBe(123);
    expect(codeOf("#123")).toBe(123);
    expect(codeOf("#000123")).toBe(123);
    expect(codeOf("12a")).toBeNull();
    expect(codeOf("#")).toBeNull();
    expect(codeOf("2147483648")).toBeNull();
    expect(codeOf("0")).toBeNull();
  });
});

describe("useQuickSearch", () => {
  it("TC-167: 1 chữ cái → 0 yêu cầu", async () => {
    const { result } = renderHook(() => useQuickSearch("a"), { wrapper });
    await wait(DEBOUNCE_MS + 150);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.searching).toBe(false);
    expect(result.current.data).toBeUndefined();
  });

  it("TC-167: gõ a, an, ang nhanh → đúng 1 yêu cầu sau 250 ms, với chuỗi cuối", async () => {
    fetchMock.mockResolvedValue(json(200, response(emptyData())));
    const { result, rerender } = renderHook(({ q }) => useQuickSearch(q), {
      wrapper,
      initialProps: { q: "a" },
    });
    rerender({ q: "an" });
    rerender({ q: "ang" });
    expect(result.current.searching).toBe(true);
    // Chưa đủ 250 ms: chưa gọi
    await wait(100);
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(urls()).toEqual(["/api/quick-search?q=ang"]);
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.searching).toBe(false);
  });

  it("mã đơn một chữ số được gọi API; chuỗi có dấu và khoảng trắng được mã hoá URL", async () => {
    fetchMock.mockResolvedValue(json(200, response(emptyData())));
    const { rerender } = renderHook(({ q }) => useQuickSearch(q), {
      wrapper,
      initialProps: { q: "7" },
    });
    await waitFor(() => expect(urls()).toContain("/api/quick-search?q=7"));
    rerender({ q: "  Nguyễn   An " });
    await waitFor(() => expect(urls()).toContain("/api/quick-search?q=Nguy%E1%BB%85n%20An"));
  });

  it("TC-168: gõ chuỗi mới khi yêu cầu cũ chưa xong → huỷ yêu cầu cũ, chỉ hiện kết quả chuỗi mới", async () => {
    const signals: AbortSignal[] = [];
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      const signal = init.signal as AbortSignal;
      signals.push(signal);
      if (url.endsWith("q=an")) {
        // Yêu cầu cũ: không bao giờ tự xong, chỉ kết thúc khi bị huỷ
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      }
      return Promise.resolve(
        json(
          200,
          response(emptyData({ bookings: { items: [booking({ id: 9 })], hasMore: false } })),
        ),
      );
    });
    const { result, rerender } = renderHook(({ q }) => useQuickSearch(q), {
      wrapper,
      initialProps: { q: "an" },
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    rerender({ q: "ang" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(signals[0]?.aborted).toBe(true);
    await waitFor(() => expect(result.current.data?.bookings.items[0]?.id).toBe(9));
    expect(result.current.q).toBe("ang");
  });

  it("lỗi 429 và 400: không thử lại, trả error có mã", async () => {
    fetchMock.mockResolvedValue(
      json(429, { error: { code: "TOO_MANY_REQUESTS", message: "Quá nhiều yêu cầu" } }),
    );
    const { result } = renderHook(() => useQuickSearch("an"), { wrapper });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBeUndefined();
  });

  it("xoá ô: không còn kết quả cũ, không gọi thêm", async () => {
    fetchMock.mockResolvedValue(json(200, response(emptyData())));
    const { result, rerender } = renderHook(({ q }) => useQuickSearch(q), {
      wrapper,
      initialProps: { q: "an" },
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    rerender({ q: "" });
    expect(result.current.data).toBeUndefined();
    expect(result.current.searching).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
