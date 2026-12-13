import type { Metadata } from "next";
import { ForgotPasswordFlow } from "@/features/auth/components/forgot-password-flow";

// Người đã đăng nhập vẫn dùng được trang này (Q8), nên không chuyển hướng và không đọc phiên ở đây.
export const metadata: Metadata = {
  title: "Quên mật khẩu",
  description: "Nhận mã xác nhận qua email để đặt lại mật khẩu tài khoản đặt sân.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordFlow />;
}
