"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isAdminPath } from "./site-width";

/**
 * Ẩn phần tử con ở khu quản trị `/admin/*` (chân trang của khách, wave2 điểm 9). Cùng cơ chế pathname
 * với SiteWidthFrame: usePathname có giá trị ngay khi render server nên HTML server và client giống
 * nhau. Phần con vẫn là Server Component truyền qua children. Link chính sách của khu quản trị nằm
 * ở cuối menu trái (AdminPolicyLinks).
 */
export function HideInAdmin({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return isAdminPath(pathname) ? null : <>{children}</>;
}
