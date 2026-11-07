import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readNext } from "@/features/auth/components/auth-link";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { LoginForm } from "@/features/auth/components/login-form";
import { getCurrentUser } from "@/lib/auth";
import { defaultPathFor } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: "Đăng nhập để đặt sân, xem đơn đặt sân và quản lý lịch sân.",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  // API lỗi thì vẫn hiện form (đăng nhập sẽ báo lỗi riêng), không chặn người dùng ở đây.
  const user = await getCurrentUser().catch(() => null);
  // Đã đăng nhập → về trang mặc định theo vai trò (AC-02.8, BR-11)
  if (user) redirect(defaultPathFor(user.role));

  const next = readNext((await searchParams).next);
  return (
    <AuthShell title="Đăng nhập" description="Đăng nhập bằng email và mật khẩu của bạn.">
      <LoginForm next={next} />
    </AuthShell>
  );
}
