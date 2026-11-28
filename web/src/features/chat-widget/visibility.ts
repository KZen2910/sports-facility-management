import { isBottomNavVisible } from "@/components/layout/bottom-nav-items";
import type { Role } from "@/lib/roles";
import { BOTTOM_NAV_REM, HIDDEN_PATHS } from "./config";

/** Có hiện nút nổi ở đường dẫn này không (BR-02). Chấp nhận dấu "/" cuối: "/staff/scan/". */
export function isChatVisible(pathname: string | null | undefined): boolean {
  if (!pathname) return true;
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return !(HIDDEN_PATHS as readonly string[]).includes(clean);
}

/**
 * Nút nổi cần nâng lên bao nhiêu rem để nằm trên BottomNav (điện thoại). Dùng đúng hàm của BottomNav
 * nên SSR (role = null) khớp, không lệch hydrate. Chỉ tính cho màn nhỏ: CSS thêm md:translate-y-0.
 */
export function fabBottomOffset(pathname: string | null | undefined, role: Role | null): number {
  return isBottomNavVisible(pathname, role) ? BOTTOM_NAV_REM : 0;
}
