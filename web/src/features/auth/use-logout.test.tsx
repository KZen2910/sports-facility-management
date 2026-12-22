// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HISTORY_STORAGE_KEY } from "@/features/chat-widget/config";
import { useLogout } from "./hooks";

// chat-widget TC-099, TC-100 (BR-09): đăng xuất xoá lịch sử chat TRƯỚC khi tải lại trang; storage lỗi
// vẫn đăng xuất được.

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn().mockResolvedValue(undefined) };
});

const assign = vi.fn();

beforeEach(() => {
  assign.mockReset();
  vi.stubGlobal("location", { assign });
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useLogout xoá lịch sử chat", () => {
  it("TC-099: khoá lịch sử không còn khi chuyển trang /login", async () => {
    sessionStorage.setItem(HISTORY_STORAGE_KEY, "{}");
    let existedAtAssign: boolean | null = null;
    assign.mockImplementation(() => {
      existedAtAssign = sessionStorage.getItem(HISTORY_STORAGE_KEY) !== null;
    });
    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(existedAtAssign).toBe(false);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
  });

  it("đăng xuất xoá khoá pháo giấy / lì xì theo đơn, giữ khoá khác", async () => {
    sessionStorage.setItem("sfc-confetti:booking:12", "1");
    sessionStorage.setItem("sfc-tet-lixi:booking:12", "1");
    sessionStorage.setItem("sfc-season-preview", "{}");
    sessionStorage.setItem("khac", "giu");
    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(sessionStorage.getItem("sfc-confetti:booking:12")).toBeNull();
    expect(sessionStorage.getItem("sfc-tet-lixi:booking:12")).toBeNull();
    expect(sessionStorage.getItem("sfc-season-preview")).toBeNull();
    expect(sessionStorage.getItem("khac")).toBe("giu");
  });

  it("TC-100: storage ném lỗi vẫn đăng xuất và chuyển trang", async () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
  });

  it("guided-tours: xoá cờ gợi ý trong phiên (đăng nhập lại được gợi ý lại, tối đa 2 lần) nhưng giữ tiến độ bài", async () => {
    sessionStorage.setItem("sfc-tour-hinted", "u:1");
    localStorage.setItem("sfc-tours:v1", JSON.stringify({ v: 1, owners: {} }));
    let hintAtAssign: string | null = "chưa gọi";
    assign.mockImplementation(() => {
      hintAtAssign = sessionStorage.getItem("sfc-tour-hinted");
    });
    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(hintAtAssign).toBeNull();
    // Đăng xuất không xoá tiến độ (BR-05)
    expect(localStorage.getItem("sfc-tours:v1")).not.toBeNull();
  });

  it("ux-power BR-07: xoá 'Gần đây' của khung Tìm nhanh (mọi người dùng) trước khi tải lại trang", async () => {
    localStorage.setItem("sfm:quick-search:recent:7", "[]");
    localStorage.setItem("sfm:quick-search:recent:8", "[]");
    localStorage.setItem("sfc-theme", "dark");
    let leftAtAssign = -1;
    assign.mockImplementation(() => {
      leftAtAssign = Object.keys(localStorage).filter((k) =>
        k.startsWith("sfm:quick-search:"),
      ).length;
    });
    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(leftAtAssign).toBe(0);
    expect(localStorage.getItem("sfc-theme")).toBe("dark");
  });

  it("seasonal-themes Q4 (TC-408): xoá khoá xem trước chủ đề theo mùa khi đăng xuất", async () => {
    sessionStorage.setItem("sfc-season-preview", JSON.stringify({ id: "noel", scope: "SITE_FX" }));
    let atAssign: string | null = "chưa gọi";
    assign.mockImplementation(() => {
      atAssign = sessionStorage.getItem("sfc-season-preview");
    });
    const { result } = renderHook(() => useLogout(), { wrapper });
    act(() => result.current.mutate());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(atAssign).toBeNull();
  });
});
