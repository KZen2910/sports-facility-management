// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useResendCountdown } from "./use-resend-countdown";

// forgot-password-otp TC-1086, TC-1087: đếm ngược 60 giây tính theo Date.now(), dọn timer khi unmount.

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useResendCountdown", () => {
  it("TC-1086: 60 → 0 giây rồi mở khoá", () => {
    const { result } = renderHook(() => useResendCountdown(true));
    expect(result.current.remaining).toBe(60);
    expect(result.current.active).toBe(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.remaining).toBe(59);
    act(() => vi.advanceTimersByTime(58_000));
    expect(result.current.remaining).toBe(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.remaining).toBe(0);
    expect(result.current.active).toBe(false);
  });

  it("không đếm khi không bắt đầu (vào bằng 'Tôi đã có mã')", () => {
    const { result } = renderHook(() => useResendCountdown(false));
    expect(result.current.remaining).toBe(0);
    expect(result.current.active).toBe(false);
  });

  it("TC-1086: start() đếm lại từ 60", () => {
    const { result } = renderHook(() => useResendCountdown(true));
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current.active).toBe(false);
    act(() => result.current.start());
    expect(result.current.remaining).toBe(60);
    expect(result.current.active).toBe(true);
  });

  it("TC-1087: đồng hồ nhảy +30 giây trong một tick vẫn ra đúng số giây", () => {
    const { result } = renderHook(() => useResendCountdown(true));
    act(() => {
      vi.setSystemTime(Date.now() + 30_000);
      vi.advanceTimersByTime(1000); // một tick; hệ thống đã đi 31 giây
    });
    expect(result.current.remaining).toBe(29);
  });

  it("TC-1087: unmount dọn timer, không còn timer chạy", () => {
    const { unmount } = renderHook(() => useResendCountdown(true));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("hết giờ thì timer tự dừng", () => {
    renderHook(() => useResendCountdown(true));
    act(() => vi.advanceTimersByTime(60_000));
    expect(vi.getTimerCount()).toBe(0);
  });
});
