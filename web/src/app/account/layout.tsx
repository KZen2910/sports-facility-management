import { RouteTransition } from "@/components/layout/route-transition";
import { AccountShell } from "@/features/account/components/account-shell";
import { AreaGate } from "@/features/auth/components/area-gate";
import { getCurrentUser } from "@/lib/auth";
import { privateMetadata } from "@/features/auth/server";
import { QuickSearchRoot } from "@/features/quick-search/quick-search-root";

// Mọi vai trò đã đăng nhập (BR-15). Khung hồ sơ dùng chung cho mọi tab: đầu trang + thanh tab; mỗi tab
// là một route con (account-tabs 4.1). Quyền riêng của tab (Đơn đặt, Thông báo: chỉ Khách) do layout
// con và requireArea của từng page kiểm.
// Trang cần đăng nhập luôn render mới, response có Cache-Control: no-store (AC-03.2).
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default async function Layout({ children }: LayoutProps<"/account">) {
  return (
    <AreaGate area="/account">
      <ShellWithUser>{children}</ShellWithUser>
      {/* Chỉ hiện cho Quản lý / Nhân viên; Khách render null (ux-power AC-02.4) */}
      <QuickSearchRoot />
    </AreaGate>
  );
}

// AreaGate đã chuyển hướng người chưa đăng nhập; getCurrentUser dùng chung kết quả (React cache).
async function ShellWithUser({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) return null;
  return (
    <AccountShell initialUser={user}>
      <RouteTransition>{children}</RouteTransition>
    </AccountShell>
  );
}
