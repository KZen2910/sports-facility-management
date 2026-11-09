import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { VenuesPage } from "@/features/venues/components/venues-page";

export const metadata: Metadata = { title: "Cụm sân" };

// Dữ liệu lấy ở trình duyệt qua TanStack Query (bộ lọc trên URL, đổi trang không tải lại page).
export default async function Page() {
  await requireArea("/admin/venues");
  return <VenuesPage />;
}
