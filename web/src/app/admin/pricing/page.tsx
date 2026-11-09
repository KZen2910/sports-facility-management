import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { PricingPage } from "@/features/pricing/components/pricing-page";

// noindex có sẵn ở layout /admin (privateMetadata).
export const metadata: Metadata = { title: "Bảng giá" };

// Dữ liệu lấy ở trình duyệt qua TanStack Query; cụm, sân con, ngày nằm trên URL (design 4).
export default async function Page() {
  await requireArea("/admin/pricing");
  return <PricingPage />;
}
