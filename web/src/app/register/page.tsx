import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readNext } from "@/features/auth/components/auth-link";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { RegisterForm } from "@/features/auth/components/register-form";
import { getCurrentUser } from "@/lib/auth";
import { defaultPathFor } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Đăng ký tài khoản",
  description: "Tạo tài khoản miễn phí để đặt sân bóng đá mini, pickleball, cầu lông online.",
  robots: { index: false, follow: false },
};

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const user = await getCurrentUser().catch(() => null);
  // Đã đăng nhập → không hiện form, về trang mặc định theo vai trò (AC-01.5, BR-11)
  if (user) redirect(defaultPathFor(user.role));

  const next = readNext((await searchParams).next);
  return (
    <AuthShell title="Đăng ký tài khoản" description="Chỉ mất một phút để bắt đầu đặt sân.">
      <RegisterForm next={next} />
    </AuthShell>
  );
}
