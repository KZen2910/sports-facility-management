// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpSection } from "./mcp-section";
import { McpTokenList } from "./mcp-token-list";
import { apiError, json, listBody, renderWithClient, tokenView } from "./mcp-test-utils";

// mcp-server FE-5: TC-166, TC-167, TC-177.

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

describe("McpTokenList: hiển thị", () => {
  it("TC-166: tên, nhãn, display, ngày, lần dùng, hết hạn; không có nút xem token", () => {
    renderWithClient(
      <McpTokenList
        tokens={[
          tokenView({ id: 1, name: "Cũ", status: "EXPIRED", expiresAt: "2026-11-01T00:00:00Z" }),
          tokenView({ id: 2, name: "Mới", scope: "READ_WRITE" }),
          tokenView({ id: 3, name: "Đã dùng", lastUsedAt: "2026-12-10T16:45:00Z" }),
        ]}
      />,
    );
    expect(screen.getAllByText("sfm_pat_…9QzK")).toHaveLength(3);
    expect(screen.getByText("Đọc và ghi")).toBeTruthy();
    expect(screen.getAllByText("Chỉ đọc")).toHaveLength(2);
    expect(screen.getByText("Đã hết hạn")).toBeTruthy();
    expect(screen.getAllByText(/Chưa dùng/)).toHaveLength(2);
    expect(screen.getAllByText("Tạo 01/12/2026")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /xem|hiện/i })).toBeNull();
  });

  it("TC-167: ngày hiển thị theo giờ Việt Nam", () => {
    renderWithClient(
      <McpTokenList
        tokens={[
          tokenView({ expiresAt: "2026-12-31T17:30:00Z", lastUsedAt: "2026-12-10T16:45:00Z" }),
        ]}
      />,
    );
    expect(screen.getByText("Hạn 01/01/2027")).toBeTruthy();
    expect(screen.getByText("Lần dùng gần nhất: 10/12/2026 23:45")).toBeTruthy();
  });
});

describe("McpTokenList: thu hồi (TC-177)", () => {
  const setup = () =>
    renderWithClient(<McpSection role="CUSTOMER" siteUrl="http://localhost:3000" />);

  it("huỷ thì không gọi DELETE; xác nhận thì DELETE đúng id và danh sách tải lại", async () => {
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
      const deleted = fetchMock.mock.calls.some(([, i]) => i?.method === "DELETE");
      return Promise.resolve(json(200, listBody(deleted ? [] : [tokenView({ id: 7 })])));
    });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Thu hồi token Laptop công ty" }));
    fireEvent.click(await screen.findByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Thu hồi token Laptop công ty" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Thu hồi" }));
    await waitFor(() => expect(screen.queryByText("Laptop công ty")).toBeNull());
    const del = fetchMock.mock.calls.find(([, i]) => i?.method === "DELETE");
    expect(String(del?.[0])).toBe("/api/me/mcp-tokens/7");
  });

  it("404: báo Không tìm thấy token và tải lại danh sách", async () => {
    let listCalls = 0;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === "DELETE") return Promise.resolve(apiError(404, "MCP_TOKEN_NOT_FOUND"));
      listCalls += 1;
      return Promise.resolve(json(200, listBody([tokenView({ id: 7 })])));
    });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Thu hồi token Laptop công ty" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Thu hồi" }));
    expect(await screen.findByText("Không tìm thấy token")).toBeTruthy();
    await waitFor(() => expect(listCalls).toBeGreaterThanOrEqual(2));
  });

  it("thu hồi gặp phiên hết hạn: chuyển /login?next=<tab đang mở>", async () => {
    fetchMock.mockImplementation((_input, init) =>
      Promise.resolve(
        init?.method === "DELETE"
          ? apiError(401, "SESSION_EXPIRED")
          : json(200, listBody([tokenView({ id: 7 })])),
      ),
    );
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Thu hồi token Laptop công ty" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Thu hồi" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fai"));
  });
});
