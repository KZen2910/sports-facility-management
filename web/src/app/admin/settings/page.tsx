import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { SeasonalThemeSettings } from "@/features/seasonal-themes/components/seasonal-theme-settings";

// Cài đặt – Chủ đề theo mùa (seasonal-themes design 4.3). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout
// /admin; requireArea gọi ĐẦU TIÊN. Dữ liệu lấy ở trình duyệt qua TanStack Query.

export const metadata: Metadata = { title: "Cài đặt" };

export default async function Page() {
  await requireArea("/admin/settings");
  return <SeasonalThemeSettings />;
}
