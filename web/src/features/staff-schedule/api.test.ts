// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ME_QUERY_KEY, startSession } from "@/features/auth/hooks";
import {
  SCHEDULE_REFETCH_MS,
  STAFF_VENUES_KEY,
  applyCheckedIn,
  staffScheduleKey,
  useStaffSchedule,
} from "./api";
import { booking, court, scheduleResponse } from "./fixtures";
import type { StaffScheduleResponse } from "./types";

// staff-schedule TC-085 (bắt buộc, design 4.3, BR-12): key, polling 60 giây chỉ khi tab hiển thị,
// cập nhật cache sau check-in.

const SLUG = "clb-pickleball-sao-mai";

describe("key và phiên", () => {
  it('key bắt đầu bằng "staff"; người khác đăng nhập → xoá lịch (có số điện thoại khách)', () => {
    expect(STAFF_VENUES_KEY).toEqual(["staff", "venues"]);
    expect(staffScheduleKey(SLUG)).toEqual(["staff", "schedule", SLUG]);
    const qc = new QueryClient();
    qc.setQueryData(staffScheduleKey(SLUG), scheduleResponse());
    startSession(qc, {
      id: 9,
      name: "B",
      email: "b@x.vn",
      phone: null,
      role: "STAFF",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    });
    expect(qc.getQueryData(staffScheduleKey(SLUG))).toBeUndefined();
    expect(qc.getQueryData(ME_QUERY_KEY)).toMatchObject({ id: 9 });
  });
});

describe("applyCheckedIn", () => {
  it("thay đơn, tóm tắt +1, rồi tải lại lịch", async () => {
    const qc = new QueryClient();
    qc.setQueryData(
      staffScheduleKey(SLUG),
      scheduleResponse({
        courts: [court({ bookings: [booking(), booking({ id: 102 })] })],
        summary: { total: 2, checkedIn: 0 },
      }),
    );
    const spy = vi.spyOn(qc, "invalidateQueries");
    await applyCheckedIn(qc, SLUG, booking({ status: "CHECKED_IN" }));
    const data = qc.getQueryData<StaffScheduleResponse>(staffScheduleKey(SLUG));
    expect(data?.data.courts[0].bookings.map((b) => b.status)).toEqual(["CHECKED_IN", "CONFIRMED"]);
    expect(data?.data.summary).toEqual({ total: 2, checkedIn: 1 });
    expect(spy).toHaveBeenCalledWith({ queryKey: staffScheduleKey(SLUG) });
  });

  it("đơn không có trong lịch / đã CHECKED_IN sẵn → tóm tắt không đổi", async () => {
    const qc = new QueryClient();
    qc.setQueryData(staffScheduleKey(SLUG), scheduleResponse());
    await applyCheckedIn(qc, SLUG, booking({ id: 999, status: "CHECKED_IN" }));
    expect(
      qc.getQueryData<StaffScheduleResponse>(staffScheduleKey(SLUG))?.data.summary.checkedIn,
    ).toBe(0);
  });
});

describe("TC-085 useStaffSchedule polling", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    fetchMock.mockReset();
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify(scheduleResponse()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    focusManager.setFocused(true);
  });
  afterEach(() => {
    cleanup();
    focusManager.setFocused(undefined);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function renderSchedule(slug: string | null) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    return renderHook(({ s }) => useStaffSchedule(s), { wrapper, initialProps: { s: slug } });
  }

  const flush = () => act(() => vi.advanceTimersByTimeAsync(0));

  it("slug null → không gọi API", async () => {
    renderSchedule(null);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tab hiển thị: 60 giây → đúng 1 request mới", async () => {
    renderSchedule(SLUG);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`/api/staff/venues/${SLUG}/schedule`);
    await act(() => vi.advanceTimersByTimeAsync(SCHEDULE_REFETCH_MS - 1_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("tab ẩn 120 giây → 0 request; hiện lại → tải lại ngay", async () => {
    renderSchedule(SLUG);
    await flush();
    act(() => focusManager.setFocused(false));
    await act(() => vi.advanceTimersByTimeAsync(2 * SCHEDULE_REFETCH_MS));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    act(() => focusManager.setFocused(true));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("đổi cụm: không giữ dữ liệu cụm cũ", async () => {
    const { result, rerender } = renderSchedule(SLUG);
    await flush();
    expect(result.current.data).toBeDefined();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    rerender({ s: "san-the-thao-anh-duong" });
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });
});
