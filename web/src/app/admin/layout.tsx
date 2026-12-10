import { AreaGate } from "@/features/auth/components/area-gate";
import { privateMetadata } from "@/features/auth/server";
import { QuickSearchRoot } from "@/features/quick-search/quick-search-root";
import { AdminShell } from "@/components/layout/admin/admin-shell";

// Chỉ Quản lý (BR-15). AreaGate hiện <Forbidden /> THAY CHO cả khung, nên khách / nhân viên
// không thấy menu quản trị (AC-01.4).
// Trang cần đăng nhập luôn render mới, response có Cache-Control: no-store (AC-03.2).
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default function Layout({ children }: LayoutProps<"/admin">) {
  return (
    <AreaGate area="/admin">
      <AdminShell>{children}</AdminShell>
      <QuickSearchRoot />
    </AreaGate>
  );
}
