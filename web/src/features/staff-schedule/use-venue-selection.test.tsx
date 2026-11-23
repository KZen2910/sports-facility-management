// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { StaffVenue } from "./types";
import { useVenueSelection } from "./use-venue-selection";

// Chọn cụm của /staff (review Nên sửa 2): ?venue, cụm không được gán, cụm bị gỡ giữa chừng.

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m) } }));

const venue = (slug: string, name: string): StaffVenue => ({
  id: slug.length,
  slug,
  name,
  isActive: true,
});
const SAO_MAI = venue("clb-pickleball-sao-mai", "CLB Pickleball Sao Mai");
const ANH_DUONG = venue("san-the-thao-anh-duong", "Sân thể thao Ánh Dương");

const fetchMock = vi.fn<typeof fetch>();
let venueCalls = 0;

function setup(param: string[], venues: StaffVenue[] = [SAO_MAI, ANH_DUONG]) {
  fetchMock.mockImplementation(async () => {
    venueCalls += 1;
    return new Response(
      JSON.stringify({ data: venues, meta: { serverTime: "2026-11-19T10:45:00.000Z" } }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ p }) => useVenueSelection(p), { wrapper, initialProps: { p: param } });
}

beforeEach(() => {
  [replace, toastError, fetchMock].forEach((f) => f.mockReset());
  venueCalls = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useVenueSelection", () => {
  it("đang tải: chưa có cụm; không ?venue → cụm đầu, không toast, không replace", async () => {
    const { result } = setup([]);
    expect(result.current.venue).toBeNull();
    await waitFor(() => expect(result.current.slug).toBe(SAO_MAI.slug));
    expect(toastError).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("?venue hợp lệ (nhiều giá trị → lấy đầu) → chọn đúng cụm", async () => {
    const { result } = setup([ANH_DUONG.slug, SAO_MAI.slug]);
    await waitFor(() => expect(result.current.slug).toBe(ANH_DUONG.slug));
    expect(replace).not.toHaveBeenCalled();
  });

  it("?venue không được gán → cụm đầu + toast một lần + router.replace", async () => {
    const { result, rerender } = setup(["nha-thi-dau-binh-minh"]);
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/staff?venue=${SAO_MAI.slug}`, {
        scroll: false,
      }),
    );
    expect(result.current.slug).toBe(SAO_MAI.slug);
    rerender({ p: ["nha-thi-dau-binh-minh"] });
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("onVenueNotFound → toast, bỏ cụm khỏi danh sách, tải lại danh sách cụm, không báo lại", async () => {
    const { result } = setup([ANH_DUONG.slug]);
    await waitFor(() => expect(result.current.slug).toBe(ANH_DUONG.slug));
    expect(result.current.isRejected(new ApiError(404, "VENUE_NOT_FOUND", "x"))).toBe(true);
    expect(result.current.isRejected(new ApiError(500, "INTERNAL_ERROR", "x"))).toBe(false);
    act(() => result.current.onVenueNotFound(ANH_DUONG.slug));
    await waitFor(() => expect(result.current.slug).toBe(SAO_MAI.slug));
    expect(result.current.venues.map((v) => v.slug)).toEqual([SAO_MAI.slug]);
    expect(toastError).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(venueCalls).toBe(2));
  });

  it("changeVenue → router.replace sang URL của cụm", () => {
    const { result } = setup([]);
    result.current.changeVenue(ANH_DUONG.slug);
    expect(replace).toHaveBeenCalledWith(`/staff?venue=${ANH_DUONG.slug}`, { scroll: false });
  });
});
