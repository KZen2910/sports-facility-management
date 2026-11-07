import { AreaGate } from "@/features/auth/components/area-gate";
import { privateMetadata } from "@/features/auth/server";

// Chỉ Khách hàng (BR-15).
// Trang cần đăng nhập luôn render mới, response có Cache-Control: no-store (AC-03.2).
export const dynamic = "force-dynamic";
export const metadata = privateMetadata;

export default function Layout({ children }: LayoutProps<"/account/bookings">) {
  return <AreaGate area="/account/bookings">{children}</AreaGate>;
}
