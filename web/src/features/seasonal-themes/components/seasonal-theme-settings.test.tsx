// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCOPE_FX_DESCRIPTION } from "../schema";
import { SeasonalThemeSettings } from "./seasonal-theme-settings";

// TC-405, 411..423: 4 trạng thái, form theo chủ đề, kiểm ngày, lưu + lỗi theo error.code, xem trước.

const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const err = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

const noel = (over: Record<string, unknown> = {}) => ({
  id: "noel",
  name: "Noel",
  priority: 1,
  mode: "AUTO",
  scope: "SITE",
  start: { month: 12, day: 1 },
  end: { month: 12, day: 31 },
  defaults: {
    mode: "AUTO",
    scope: "SITE",
    start: { month: 12, day: 1 },
    end: { month: 12, day: 31 },
  },
  version: 0,
  updatedAt: null,
  updatedBy: null,
  ...over,
});
const list = (themes: unknown[]) => json(200, { data: { themes } });

const fetchMock = vi.fn<typeof fetch>();
const puts: unknown[] = [];

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SeasonalThemeSettings />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  puts.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("/admin/settings", () => {
  it("TC-411: đang tải → có dữ liệu, h1 và h2 đúng", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    expect(screen.getByRole("status", { name: /đang tải/i })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Noel" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Chủ đề theo mùa" })).toBeTruthy();
    expect(screen.getByText("Đang dùng mặc định")).toBeTruthy();
  });

  it("TC-412: lỗi có nút Thử lại; rỗng có hướng dẫn", async () => {
    fetchMock.mockResolvedValueOnce(err(500, "INTERNAL"));
    setup();
    const retry = await screen.findByRole("button", { name: /thử lại/i });
    fetchMock.mockResolvedValue(list([]));
    fireEvent.click(retry);
    expect(await screen.findByText("Chưa có chủ đề nào")).toBeTruthy();
  });

  it("TC-419: mô tả mức Cả trang + hiệu ứng chỉ hiện khi chọn mức đó", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    expect(screen.queryByText(SCOPE_FX_DESCRIPTION)).toBeNull();
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    fireEvent.click(radios.find((r) => r.value === "SITE_FX")!);
    expect(await screen.findByText(SCOPE_FX_DESCRIPTION)).toBeTruthy();
  });

  it("TC-414: ngày sai không gọi API, báo lỗi dưới ô", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.change(screen.getByLabelText("Ngày bắt đầu"), { target: { value: "31/02" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Ngày không hợp lệ")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-415: lưu thành công gửi version, toast, cập nhật dòng 'Sửa gần nhất'", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") {
        puts.push(JSON.parse(String(init.body)));
        return json(200, {
          data: {
            theme: noel({
              mode: "ON",
              version: 1,
              updatedAt: "2026-12-01T03:00:00.000Z",
              updatedBy: { id: 1, name: "Quản lý" },
            }),
          },
        });
      }
      return list([noel()]);
    });
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(
      (screen.getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === "ON")!,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(puts[0]).toMatchObject({ mode: "ON", scope: "SITE", version: 0 });
    expect(await screen.findByText(/Sửa gần nhất bởi Quản lý/)).toBeTruthy();
  });

  it("TC-416: 409 SEASONAL_THEME_CHANGED hiện thông báo và nút Tải lại", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT" ? err(409, "SEASONAL_THEME_CHANGED") : list([noel()]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText(/vừa được người khác thay đổi/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /tải lại/i })).toBeTruthy();
  });

  it("TC-417: tài khoản demo (403) chỉ báo toast", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "PUT" ? err(403, "DEMO_ACCOUNT_READONLY") : list([noel()]),
    );
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("TC-420: Xem trước ghi sessionStorage, không gọi API", async () => {
    fetchMock.mockResolvedValue(list([noel()]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: /xem trước/i }));
    expect(window.sessionStorage.getItem("sfc-season-preview")).toContain("noel");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-423: Khôi phục mặc định chỉ điền form, không lưu", async () => {
    fetchMock.mockResolvedValue(list([noel({ mode: "OFF", version: 2 })]));
    setup();
    await screen.findByRole("heading", { name: "Noel" });
    fireEvent.click(screen.getByRole("button", { name: "Khôi phục mặc định" }));
    const auto = (screen.getAllByRole("radio") as HTMLInputElement[]).find(
      (r) => r.value === "AUTO",
    )!;
    await waitFor(() => expect(auto.checked).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
