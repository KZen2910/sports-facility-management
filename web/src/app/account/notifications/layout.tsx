import { AreaGate } from "@/features/auth/components/area-gate";
import { privateMetadata } from "@/features/auth/server";

// Chỉ Khách hàng (account-tabs 9.7, Q17): Nhân viên / Quản lý thấy "không có quyền" như /account/bookings.
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default function Layout({ children }: LayoutProps<"/account/notifications">) {
  return <AreaGate area="/account/notifications">{children}</AreaGate>;
}
