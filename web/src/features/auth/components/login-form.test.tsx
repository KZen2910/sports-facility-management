// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuthFlash, peekAuthFlash, setAuthFlash } from "../auth-flash";
import { LoginForm } from "./login-form";

// forgot-password-otp TC-1092 (AC-01.1, AC-02.1, BR-14): link "Quên mật khẩu?" và thông báo sau khi đặt lại.

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

beforeEach(() => clearAuthFlash());
afterEach(cleanup);

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginForm next={null} />
    </QueryClientProvider>,
  );

describe("LoginForm – quên mật khẩu", () => {
  it("TC-1092: link 'Quên mật khẩu?' tới /forgot-password, KHÔNG gắn email lên URL; email qua bộ nhớ", () => {
    mount();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " An@Gmail.com " } });
    const link = screen.getByRole("link", { name: "Quên mật khẩu?" });
    expect(link.getAttribute("href")).toBe("/forgot-password");
    // chặn điều hướng thật của jsdom
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(peekAuthFlash()).toEqual({ email: "An@Gmail.com" });
  });

  it("TC-1092: sau khi đặt lại → hiện thông báo và email điền sẵn, chỉ một lần", () => {
    setAuthFlash({
      email: "an@gmail.com",
      notice: "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới",
    });
    mount();
    expect(screen.getByRole("status").textContent).toBe(
      "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới",
    );
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("an@gmail.com");
    expect(peekAuthFlash()).toEqual({});
    cleanup();
    mount();
    expect(screen.queryByRole("status")).toBeNull();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
  });
});
