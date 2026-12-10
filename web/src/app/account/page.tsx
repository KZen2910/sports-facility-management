import type { Metadata } from "next";
import { ProfilePage } from "@/features/account/components/profile-page";
import { requireArea } from "@/features/auth/server";
import { getSiteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Hồ sơ" };

// Hồ sơ (design my-account 4.2): mọi vai trò. Riêng tư: layout đặt noindex + AreaGate; requireArea
// gọi ĐẦU TIÊN, trả người đang đăng nhập (GET /api/auth/me) làm giá trị đầu của form.
export default async function AccountPage() {
  const user = await requireArea("/account");
  return <ProfilePage user={user} siteUrl={getSiteUrl()} />;
}
