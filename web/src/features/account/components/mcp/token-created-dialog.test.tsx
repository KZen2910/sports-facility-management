// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpSection } from "./mcp-section";
import { TokenCreatedDialog } from "./token-created-dialog";
import { fakeSecret, json, listBody, newClient, tokenView } from "./mcp-test-utils";

// mcp-server FE-5: TC-172, TC-173, TC-174, TC-175.

vi.mock("next/navigation", () => ({
  usePathname: () => "/account/ai",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const SITE = "http://localhost:3000";
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("TokenCreatedDialog", () => {
  it("TC-172: có token, cảnh báo một lần, nút Sao chép có aria-label, mẫu đã điền URL và token", () => {
    const secret = fakeSecret();
    render(<TokenCreatedDialog secret={secret} siteUrl={SITE} role="CUSTOMER" onClose={vi.fn()} />);
    expect(screen.getByTestId("mcp-secret").textContent).toBe(secret);
    expect(
      screen.getByText("Token chỉ hiện một lần. Hãy lưu lại ngay, không chia sẻ cho người khác."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sao chép token" })).toBeTruthy();
    const command = screen.getByLabelText("Lệnh Claude Code").textContent ?? "";
    expect(command).toContain(`${SITE}/api/mcp`);
    expect(command).toContain(`Bearer ${secret}`);
    expect(screen.getByLabelText("Cấu hình mcp-remote").textContent).toContain(secret);
    expect(screen.getByText(/dự kiến, chưa xác minh/)).toBeTruthy();
  });

  it("TC-173: Sao chép gọi writeText đúng token và báo Đã sao chép", async () => {
    const secret = fakeSecret();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<TokenCreatedDialog secret={secret} siteUrl={SITE} role="CUSTOMER" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Sao chép token" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(secret));
    expect(await screen.findByText("Đã sao chép")).toBeTruthy();
  });

  it("TC-173: clipboard lỗi hiện hướng dẫn sao chép tay, không vỡ", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(
      <TokenCreatedDialog secret={fakeSecret()} siteUrl={SITE} role="CUSTOMER" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sao chép token" }));
    expect(await screen.findByText(/sao chép bằng tay/)).toBeTruthy();
    expect(screen.getByTestId("mcp-secret")).toBeTruthy();
  });

  it("TC-174: VS Code dùng biến môi trường, Claude Code không có --scope project", () => {
    const secret = fakeSecret();
    render(<TokenCreatedDialog secret={secret} siteUrl={SITE} role="STAFF" onClose={vi.fn()} />);
    const vscode = screen.getByLabelText("Cấu hình VS Code").textContent ?? "";
    expect(vscode).toContain("${SFM_MCP_TOKEN}");
    expect(vscode).not.toContain(secret);
    expect(screen.getByLabelText("Lệnh Claude Code").textContent).not.toContain("--scope project");
  });

  it("TC-175: tạo xong rồi đóng, token không còn trong DOM, cache hay storage", async () => {
    const secret = fakeSecret();
    let created = false;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === "POST") {
        created = true;
        return Promise.resolve(json(201, { data: { token: tokenView(), secret } }));
      }
      return Promise.resolve(json(200, listBody(created ? [tokenView()] : [])));
    });
    const client = newClient();
    render(
      <QueryClientProvider client={client}>
        <McpSection role="CUSTOMER" siteUrl={SITE} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tạo token" }));
    fireEvent.change(await screen.findByLabelText("Tên token"), { target: { value: "Máy A" } });
    fireEvent.click(screen.getByRole("button", { name: "Tạo" }));
    expect((await screen.findByTestId("mcp-secret")).textContent).toBe(secret);

    fireEvent.click(screen.getByRole("button", { name: "Tôi đã lưu token" }));
    await waitFor(() => expect(screen.queryByTestId("mcp-secret")).toBeNull());
    expect(document.body.innerHTML).not.toContain(secret);
    const cache = JSON.stringify([
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
      client
        .getMutationCache()
        .getAll()
        .map((m) => [m.state.data, m.state.variables]),
    ]);
    expect(cache).not.toContain(secret);
    expect(JSON.stringify({ ...localStorage })).not.toContain(secret);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(secret);
    expect(await screen.findByText("sfm_pat_…9QzK")).toBeTruthy();
  });

  it("TC-180: có role=dialog với tên; Esc gọi đóng", () => {
    const onClose = vi.fn();
    render(
      <TokenCreatedDialog secret={fakeSecret()} siteUrl={SITE} role="ADMIN" onClose={onClose} />,
    );
    const dialog = screen.getByRole("dialog", { name: "Token đã tạo" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("bấm ra ngoài hộp thoại không đóng (tránh mất token); nút Tôi đã lưu token đóng", () => {
    const onClose = vi.fn();
    render(
      <TokenCreatedDialog secret={fakeSecret()} siteUrl={SITE} role="ADMIN" onClose={onClose} />,
    );
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    expect(overlay).toBeTruthy();
    fireEvent.pointerDown(overlay);
    fireEvent.pointerUp(overlay);
    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã lưu token" }));
    expect(onClose).toHaveBeenCalled();
  });
});
