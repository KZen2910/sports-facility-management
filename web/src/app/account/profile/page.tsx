import type { Metadata } from "next";
import { ProfilePage } from "@/features/account/components/profile-page";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Thông tin cá nhân" };

// Tab Thông tin cá nhân (account-tabs 4.1): mọi vai trò. Riêng tư: layout đặt noindex + AreaGate;
// requireArea gọi ĐẦU TIÊN, trả người đang đăng nhập làm giá trị đầu của form.
export default async function Page() {
  const user = await requireArea("/account");
  return <ProfilePage user={user} />;
}
