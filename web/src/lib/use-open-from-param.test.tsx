// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useOpenFromParam } from "./use-open-from-param";

// ux-power BR-04: lối tắt "?create=1" / "?export=1" mở sẵn hộp thoại rồi xoá tham số khỏi URL.

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("useOpenFromParam", () => {
  it("?create=1 → true và xoá tham số, giữ tham số khác", () => {
    window.history.replaceState(null, "", "/admin/staff?create=1&status=active");
    const { result } = renderHook(() => useOpenFromParam("create"));
    expect(result.current).toBe(true);
    expect(window.location.search).toBe("?status=active");
  });

  it("không có tham số, giá trị khác 1, hoặc lặp → false và không đụng URL", () => {
    for (const search of ["", "?create=0", "?create=1&create=1", "?export=1"]) {
      window.history.replaceState(null, "", `/admin/staff${search}`);
      const { result, unmount } = renderHook(() => useOpenFromParam("create"));
      expect(result.current).toBe(false);
      expect(window.location.search).toBe(search);
      unmount();
    }
  });
});
