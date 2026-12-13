import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Hồ sơ" };

// /account chuyển sang tab mặc định; `/login?next=/account` cũ vẫn tới được tab này. requireArea gọi
// ĐẦU TIÊN (chưa đăng nhập → /login?next=/account như trước).
export default async function AccountPage() {
  await requireArea("/account");
  redirect("/account/profile");
}
