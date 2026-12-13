// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangePasswordForm } from "./change-password-form";

// my-account FE-6, TC-146 / TC-111: nhánh 409 PASSWORD_CHANGE_CONFLICT [Q-QA-02] (khối báo + nút
// "Tải lại trang", không đăng xuất, xoá 3 ô), 422 sai mật khẩu hiện tại, 204 thành công.

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/account/password",
  useRouter: () => ({ push }),
}));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m) } }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  toastSuccess.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const errorResponse = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: "x" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const newClient = () => new QueryClient({ defaultOptions: { mutations: { retry: false } } });

function setup() {
  render(
    <QueryClientProvider client={newClient()}>
      <ChangePasswordForm />
    </QueryClientProvider>,
  );
  const current = screen.getByLabelText("Mật khẩu hiện tại") as HTMLInputElement;
  const next = screen.getByLabelText("Mật khẩu mới") as HTMLInputElement;
  const confirm = screen.getByLabelText("Nhập lại mật khẩu mới") as HTMLInputElement;
  fireEvent.change(current, { target: { value: "Demo@12345" } });
  fireEvent.change(next, { target: { value: "Matkhau2026" } });
  fireEvent.change(confirm, { target: { value: "Matkhau2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
  return { current, next, confirm };
}

describe("ChangePasswordForm", () => {
  it("TC-1093 (forgot-password-otp BR-14): có link 'Quên mật khẩu hiện tại?' tới /forgot-password", () => {
    render(
      <QueryClientProvider client={newClient()}>
        <ChangePasswordForm />
      </QueryClientProvider>,
    );
    const link = screen.getByRole("link", { name: "Quên mật khẩu hiện tại?" });
    expect(link.getAttribute("href")).toBe("/forgot-password");
  });

  it("TC-179 (mcp-server BR-04): báo trước đổi mật khẩu sẽ thu hồi mọi token MCP", () => {
    render(
      <QueryClientProvider client={newClient()}>
        <ChangePasswordForm />
      </QueryClientProvider>,
    );
    // account-tabs AC-01.7: thêm câu báo các thiết bị khác sẽ bị đăng xuất
    const note = screen.getByText(/Đổi mật khẩu sẽ thu hồi mọi token MCP\./);
    expect(note.textContent).toContain("Các thiết bị khác sẽ bị đăng xuất");
  });

  it("3 ô type=password có autoComplete đúng", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { current, next, confirm } = setup();
    expect([current.type, next.type, confirm.type]).toEqual(["password", "password", "password"]);
    expect(current.autocomplete).toBe("current-password");
    expect(next.autocomplete).toBe("new-password");
    expect(confirm.autocomplete).toBe("new-password");
  });

  it("review L2: HTML từ server có method=post và nút Đổi mật khẩu khoá (chưa hydrate)", () => {
    const html = renderToString(
      <QueryClientProvider client={newClient()}>
        <ChangePasswordForm />
      </QueryClientProvider>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("form")?.getAttribute("method")).toBe("post");
    expect(doc.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  });

  it("sau khi hydrate nút Đổi mật khẩu bấm được", () => {
    render(
      <QueryClientProvider client={newClient()}>
        <ChangePasswordForm />
      </QueryClientProvider>,
    );
    const button = screen.getByRole("button", { name: "Đổi mật khẩu" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it("403 DEMO_ACCOUNT_READONLY: khối báo câu tiếng Việt, không chuyển /login, xoá 3 ô", async () => {
    fetchMock.mockResolvedValue(errorResponse(403, "DEMO_ACCOUNT_READONLY"));
    const { current, next, confirm } = setup();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ");
    expect(screen.queryByRole("button", { name: "Tải lại trang" })).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect([current.value, next.value, confirm.value]).toEqual(["", "", ""]);
  });

  it("409 PASSWORD_CHANGE_CONFLICT: khối báo + Tải lại trang, không chuyển /login, xoá 3 ô", async () => {
    fetchMock.mockResolvedValue(errorResponse(409, "PASSWORD_CHANGE_CONFLICT"));
    const { current, next, confirm } = setup();
    await waitFor(() =>
      expect(
        screen.getByText("Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang"),
      ).toBeTruthy(),
    );
    expect(screen.getByRole("button", { name: "Tải lại trang" })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect([current.value, next.value, confirm.value]).toEqual(["", "", ""]);
  });

  it("Tải lại trang gọi window.location.reload", async () => {
    fetchMock.mockResolvedValue(errorResponse(409, "PASSWORD_CHANGE_CONFLICT"));
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, reload },
    });
    try {
      setup();
      const button = await screen.findByRole("button", { name: "Tải lại trang" });
      fireEvent.click(button);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });

  it("422 INVALID_CURRENT_PASSWORD: lỗi dưới ô hiện tại, ô đó trống, 2 ô kia giữ", async () => {
    fetchMock.mockResolvedValue(errorResponse(422, "INVALID_CURRENT_PASSWORD"));
    const { current, next, confirm } = setup();
    await waitFor(() => expect(screen.getByText("Mật khẩu hiện tại không đúng")).toBeTruthy());
    expect(current.value).toBe("");
    expect(current.getAttribute("aria-invalid")).toBe("true");
    expect([next.value, confirm.value]).toEqual(["Matkhau2026", "Matkhau2026"]);
  });

  it("401: chuyển /login?next=<tab đang mở>", async () => {
    fetchMock.mockResolvedValue(errorResponse(401, "SESSION_EXPIRED"));
    setup();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fpassword"));
  });

  it("204: xoá 3 ô, toast Đã đổi mật khẩu", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const { current, next, confirm } = setup();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã đổi mật khẩu"));
    expect([current.value, next.value, confirm.value]).toEqual(["", "", ""]);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, string>;
    expect(body).toEqual({
      currentPassword: "Demo@12345",
      newPassword: "Matkhau2026",
      confirmPassword: "Matkhau2026",
    });
  });
});
