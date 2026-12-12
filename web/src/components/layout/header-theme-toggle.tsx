"use client";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useMe } from "@/features/auth/hooks";

/**
 * Nút Sáng / Tối ở header (ui-shell Q3). Đã đăng nhập thì dưới 640px nút nằm trong ngăn kéo tài khoản nên ở
 * header chỉ còn là khoảng trống vô hình (`visibility: hidden`, không vào cây truy cập / thứ tự Tab: chỉ còn một
 * switch). Giữ nguyên chỗ (không display:none) vì `me` chỉ biết sau hydrate (header của trang công khai là tĩnh,
 * cookie phiên là httpOnly): gỡ chỗ sau khi biết đăng nhập sẽ đẩy các phần tử bên trái nút (ô "Tìm nhanh" ở
 * #header-actions) sang phải, tức là CLS. Dùng lại query ["me"] của UserNav nên không thêm request.
 */
export function HeaderThemeToggle() {
  const me = useMe();
  // tt-hide-sm: luật trong theme-toggle.css (`.tt-root` đặt display bằng CSS thường nên lớp utilities của Tailwind không ghi đè được)
  return <ThemeToggle className={me.data ? "tt-hide-sm" : undefined} />;
}
