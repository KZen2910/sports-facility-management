"use client";

import { useEffect, useState } from "react";
import { AuthShell } from "./auth-shell";
import { clearAuthFlash, peekAuthFlash } from "../auth-flash";
import { RequestCodeForm } from "./request-code-form";
import { ResetPasswordForm } from "./reset-password-form";

type State =
  | { step: "request"; email: string; returned: boolean }
  | { step: "reset"; email: string; justSent: boolean };

/**
 * Trang quên mật khẩu 2 bước (design 4). Bước và email chỉ nằm trong state: tải lại trang thì về bước 1
 * (AC-05.4), không URL / storage (BR-15). Mỗi bước đúng một h1 (đổi theo bước).
 * Email điền sẵn lấy từ ô email của /login qua auth-flash (chỉ có khi điều hướng phía client).
 */
export function ForgotPasswordFlow() {
  const [state, setState] = useState<State>(() => ({
    step: "request",
    email: peekAuthFlash().email ?? "",
    returned: false,
  }));

  // Đã lấy email, xoá để lần mở sau không còn (đọc một lần)
  useEffect(() => clearAuthFlash(), []);

  if (state.step === "reset") {
    return (
      <AuthShell
        title="Nhập mã xác nhận"
        description="Nhập mã gồm 6 chữ số trong email và chọn mật khẩu mới."
      >
        <ResetPasswordForm
          key={state.email}
          email={state.email}
          justSent={state.justSent}
          onChangeEmail={() => setState({ step: "request", email: state.email, returned: true })}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Quên mật khẩu" description="Nhập email để nhận mã đặt lại mật khẩu.">
      <RequestCodeForm
        defaultEmail={state.email}
        focusOnMount={state.returned}
        onSent={(email) => setState({ step: "reset", email, justSent: true })}
        onHaveCode={(email) => setState({ step: "reset", email, justSent: false })}
      />
    </AuthShell>
  );
}
