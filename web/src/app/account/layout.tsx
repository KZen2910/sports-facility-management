import { RouteTransition } from "@/components/layout/route-transition";
import { AreaGate } from "@/features/auth/components/area-gate";
import { privateMetadata } from "@/features/auth/server";
import { QuickSearchRoot } from "@/features/quick-search/quick-search-root";

// Mọi vai trò đã đăng nhập (BR-15).
// Trang cần đăng nhập luôn render mới, response có Cache-Control: no-store (AC-03.2).
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default function Layout({ children }: LayoutProps<"/account">) {
  return (
    <AreaGate area="/account">
      {/* Móc trang trí chủ đề Noel (tất + kẹo gậy ở đầu trang); không có chiều cao, không nội dung */}
      <div aria-hidden="true" data-season-slot="account-head" className="relative" />
      <RouteTransition>{children}</RouteTransition>
      {/* Chỉ hiện cho Quản lý / Nhân viên; Khách render null (ux-power AC-02.4) */}
      <QuickSearchRoot />
    </AreaGate>
  );
}
