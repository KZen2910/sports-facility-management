// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearAuthFlash, peekAuthFlash, setAuthFlash, takeAuthFlash } from "./auth-flash";

// forgot-password-otp TC-1073, TC-1074 (BR-15): chuyển email giữa /login và /forgot-password chỉ qua
// bộ nhớ module, đọc một lần, không chạm localStorage / sessionStorage / URL.

afterEach(() => {
  clearAuthFlash();
  vi.restoreAllMocks();
});

describe("auth-flash", () => {
  it("TC-1073: đọc một lần rồi xoá", () => {
    setAuthFlash({ email: "an@gmail.com", notice: "Đã đặt lại" });
    expect(takeAuthFlash()).toEqual({ email: "an@gmail.com", notice: "Đã đặt lại" });
    expect(takeAuthFlash()).toEqual({});
  });

  it("peek không xoá; clear xoá", () => {
    setAuthFlash({ email: "an@gmail.com" });
    expect(peekAuthFlash()).toEqual({ email: "an@gmail.com" });
    expect(peekAuthFlash()).toEqual({ email: "an@gmail.com" });
    clearAuthFlash();
    expect(peekAuthFlash()).toEqual({});
  });

  it("ghi đè giá trị cũ và bỏ trường rỗng", () => {
    setAuthFlash({ email: "a@x.vn", notice: "n" });
    setAuthFlash({ email: "" });
    expect(peekAuthFlash()).toEqual({});
  });

  it("TC-1074: không chạm localStorage, sessionStorage hay URL", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const before = window.location.href;
    setAuthFlash({ email: "an@gmail.com", notice: "x" });
    peekAuthFlash();
    takeAuthFlash();
    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
    expect(window.location.href).toBe(before);
  });
});
