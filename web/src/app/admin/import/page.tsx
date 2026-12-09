import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { ImportPage } from "@/features/excel-import/components/import-page";

// noindex có sẵn ở layout /admin (privateMetadata); robots.ts đã chặn /admin.
export const metadata: Metadata = { title: "Nhập từ Excel" };

// Cụm sân nằm trên URL (?venueId=); dữ liệu lấy ở trình duyệt qua TanStack Query.
export default async function Page() {
  await requireArea("/admin/import");
  return <ImportPage />;
}
