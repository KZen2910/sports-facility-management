import { RouteTransition } from "@/components/layout/route-transition";
import { AreaGate } from "@/features/auth/components/area-gate";
import { privateMetadata } from "@/features/auth/server";
import { QuickSearchRoot } from "@/features/quick-search/quick-search-root";
import { StaffRealtimeProvider } from "@/features/live-chat/components/staff-realtime-provider";

// Nhân viên và Quản lý (BR-15).
// Trang cần đăng nhập luôn render mới, response có Cache-Control: no-store (AC-03.2).
// StaffRealtimeProvider (live-chat): một luồng SSE cho mọi trang /staff/*, huy hiệu "Hộp thư" và "(n)"
// ở tiêu đề tab. Nằm TRONG AreaGate nên người không có quyền không bao giờ mở luồng.
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default function Layout({ children }: LayoutProps<"/staff">) {
  return (
    <AreaGate area="/staff">
      <StaffRealtimeProvider>
        <RouteTransition>{children}</RouteTransition>
      </StaffRealtimeProvider>
      <QuickSearchRoot />
    </AreaGate>
  );
}
