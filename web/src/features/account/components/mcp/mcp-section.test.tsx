// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpSection } from "./mcp-section";
import { apiError, json, listBody, renderWithClient, tokenView } from "./mcp-test-utils";

// mcp-server FE-5: TC-163, TC-164, TC-165, TC-168 (4 trạng thái + trạng thái tắt).

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/account/ai",
  useRouter: () => ({ refresh: vi.fn(), push }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = () =>
  renderWithClient(<McpSection role="CUSTOMER" siteUrl="http://localhost:3000" />);

describe("McpSection", () => {
  it("TC-163: đang tải hiện skeleton, không có danh sách hay nút lỗi", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    setup();
    expect(screen.getByTestId("mcp-skeleton")).toBeTruthy();
    expect(screen.queryByText("Laptop công ty")).toBeNull();
    expect(screen.queryByText("Chưa có token nào")).toBeNull();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("TC-164: lỗi hiện câu tiếng Việt + Thử lại, bấm thì tải lại", async () => {
    fetchMock
      .mockResolvedValueOnce(apiError(500, "INTERNAL_ERROR"))
      .mockResolvedValueOnce(json(200, listBody([tokenView()])));
    setup();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.getByRole("alert").textContent).toContain("Máy chủ đang gặp sự cố");
    expect(screen.getByRole("alert").textContent).not.toMatch(/500|INTERNAL/);
    fireEvent.click(retry);
    expect(await screen.findByText("Laptop công ty")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("TC-165: rỗng hiện hướng dẫn và nút Tạo token", async () => {
    fetchMock.mockResolvedValue(json(200, listBody([])));
    setup();
    expect(await screen.findByText("Chưa có token nào")).toBeTruthy();
    expect(screen.getByText("Tạo token để kết nối Claude Desktop hoặc IDE")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tạo token" })).toBeTruthy();
  });

  it("có dữ liệu: hiện danh sách và nút Tạo token", async () => {
    fetchMock.mockResolvedValue(json(200, listBody([tokenView()])));
    setup();
    expect(await screen.findByText("Laptop công ty")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tạo token" })).toBeTruthy();
  });

  it("TC-168: MCP tắt hiện dải tạm tắt, ẩn nút tạo, danh sách vẫn hiện", async () => {
    fetchMock.mockResolvedValue(json(200, listBody([tokenView()], false)));
    setup();
    expect(await screen.findByText("Laptop công ty")).toBeTruthy();
    expect(screen.getByText("Kết nối ứng dụng AI đang tạm tắt")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tạo token" })).toBeNull();
  });

  it("TC-180: bấm Tạo token mở hộp thoại có tên; Esc đóng", async () => {
    fetchMock.mockResolvedValue(json(200, listBody([])));
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Tạo token" }));
    const dialog = await screen.findByRole("dialog", { name: "Tạo token MCP" });
    expect(screen.getByLabelText("Tên token")).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // TC-186: focus quay về nút mở
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tạo token" })),
    );
  });

  it.each(["UNAUTHORIZED", "SESSION_EXPIRED"])(
    "lỗi tải danh sách %s: chuyển /login?next=<tab đang mở>",
    async (code) => {
      fetchMock.mockResolvedValue(apiError(401, code));
      setup();
      await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fai"));
    },
  );
});
