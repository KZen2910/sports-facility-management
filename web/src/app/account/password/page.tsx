import type { Metadata } from "next";
import { PasswordPage } from "@/features/account/components/password-page";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Đổi mật khẩu" };

export default async function Page() {
  await requireArea("/account");
  return <PasswordPage />;
}
