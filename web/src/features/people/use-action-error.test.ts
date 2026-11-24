// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { ACTION_FALLBACK_MESSAGE, DEMO_MESSAGE, STAFF_NOT_FOUND_MESSAGE } from "./errors";
import { useActionError } from "./use-action-error";

// people Nên sửa 1 (review code): một hook quyết định lỗi ghi nào đóng hộp, lỗi nào giữ hộp.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m) } }));

const onClose = vi.fn();
const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "msg", details);

function handle(error: unknown): string | null {
  const { result } = renderHook(() => useActionError(onClose));
  return result.current(error);
}

beforeEach(() => {
  [push, refresh, toastError, onClose].forEach((f) => f.mockReset());
  window.history.replaceState(null, "", "/admin/staff?q=an");
});

describe("useActionError", () => {
  it("401 → /login?next=<trang hiện tại>, không đóng hộp", () => {
    expect(handle(err(401, "SESSION_EXPIRED"))).toBeNull();
    expect(push).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/admin/staff?q=an")}`);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("403 FORBIDDEN → đóng hộp, router.refresh()", () => {
    expect(handle(err(403, "FORBIDDEN"))).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("đối tượng không còn → đóng hộp, toast", () => {
    expect(handle(err(404, "STAFF_NOT_FOUND"))).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    expect(toastError).toHaveBeenCalledWith(STAFF_NOT_FOUND_MESSAGE);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("demo / lỗi lạ → giữ hộp, trả câu để hiện trong hộp", () => {
    expect(handle(err(403, "DEMO_ACCOUNT_READONLY"))).toBe(DEMO_MESSAGE);
    expect(handle(new Error("boom"))).toBe(ACTION_FALLBACK_MESSAGE);
    expect(onClose).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });
});
