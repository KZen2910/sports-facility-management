// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { useAuthRedirect } from "./use-auth-redirect";

// Hook dùng chung của danh sách đơn và hộp huỷ đơn (review Nên sửa 2).

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
  window.history.replaceState(null, "", "/");
});

describe("useAuthRedirect", () => {
  it("không lỗi / lỗi khác: không chuyển trang, trả false", () => {
    const { result, rerender } = renderHook(({ error }) => useAuthRedirect(error), {
      initialProps: { error: null as unknown },
    });
    expect(result.current).toBe(false);
    rerender({ error: new ApiError(500, "INTERNAL_ERROR", "x") });
    expect(result.current).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });

  it("401 SESSION_EXPIRED: chuyển /login?next=<trang + tab + trang số>, trả true", () => {
    window.history.replaceState(null, "", "/account/bookings?tab=past&page=2");
    const { result } = renderHook(() => useAuthRedirect(new ApiError(401, "SESSION_EXPIRED", "x")));
    expect(result.current).toBe(true);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent("/account/bookings?tab=past&page=2")}`,
    );
  });
});
