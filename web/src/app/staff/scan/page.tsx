import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { SCAN_PAGE_TITLE } from "@/features/check-in/constants";
import { ScanPage } from "@/features/check-in/components/scan-page";

// Quét mã QR check-in (design wave6 1.4). Riêng tư: layout /staff đặt noindex + AreaGate (Nhân viên,
// Quản lý); requireArea gọi ĐẦU TIÊN. Nội dung là client component (camera, gọi API).

export const metadata: Metadata = { title: SCAN_PAGE_TITLE };

export default async function Page() {
  await requireArea("/staff/scan");
  return <ScanPage />;
}
