"use client";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useMe } from "@/features/auth/hooks";

/**
 * Nút Sáng / Tối ở header (ui-shell Q3). Đã đăng nhập thì dưới 640px nút nằm trong ngăn kéo tài khoản
 * nên ở header bị gỡ khỏi màn hình (display:none, không vào cây truy cập: chỉ còn một switch). Dùng
 * lại query ["me"] của UserNav nên không thêm request. Phần tử còn lại (logo bên trái, nút tài khoản
 * mép phải) không đổi vị trí khi nút biến mất.
 */
export function HeaderThemeToggle() {
  const me = useMe();
  // tt-hide-sm: .tt-root đặt display bằng CSS thường (không nằm trong layer) nên lớp `max-sm:hidden` của
  // Tailwind không thắng được; luật `.tt-root.tt-hide-sm` trong theme-toggle.css mới thật sự ẩn.
  return <ThemeToggle className={me.data ? "tt-hide-sm max-sm:hidden" : undefined} />;
}
