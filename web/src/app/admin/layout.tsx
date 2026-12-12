import { cookies } from "next/headers";
import { AreaGate } from "@/features/auth/components/area-gate";
import { privateMetadata } from "@/features/auth/server";
import { QuickSearchRoot } from "@/features/quick-search/quick-search-root";
import { AdminShell } from "@/components/layout/admin/admin-shell";
import { SIDEBAR_COOKIE, parseSidebarCookie } from "@/components/layout/admin/sidebar-state";

// Chỉ Quản lý (BR-15). AreaGate hiện <Forbidden /> THAY CHO cả khung, nên khách / nhân viên
// không thấy menu quản trị (AC-01.4).
// Trang cần đăng nhập luôn render mới, response có Cache-Control: no-store (AC-03.2).
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default async function Layout({ children }: LayoutProps<"/admin">) {
  // Thanh bên thu gọn lưu bằng cookie để HTML đầu đã đúng bề rộng (ui-shell US-01); giá trị lạ → mở rộng
  const collapsed = parseSidebarCookie((await cookies()).get(SIDEBAR_COOKIE)?.value);
  return (
    <AreaGate area="/admin">
      <AdminShell initialCollapsed={collapsed}>{children}</AdminShell>
      <QuickSearchRoot />
    </AreaGate>
  );
}
