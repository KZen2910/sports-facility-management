"use client";

import { useMediaQuery } from "@/hooks/use-media-query";
import type { CurrentUser } from "../types";
import { AccountDrawer } from "./account-drawer";
import { AccountDropdown } from "./account-dropdown";

/** Dưới 640px dùng ngăn kéo, từ 640px dùng dropdown (ui-shell Q4). */
export const NARROW_QUERY = "(max-width: 639.98px)";

// Menu tài khoản khi đã đăng nhập. Tách khỏi UserNav và tải sau (next/dynamic) để khách chưa đăng nhập
// – phần lớn lượt xem trang công khai – không phải tải / hydrate Radix DropdownMenu hay Dialog (bước 14,
// Lighthouse Mobile). UserMenu là ssr:false nên lần render đầu đã dùng giá trị thật của matchMedia
// (không lệch hydration). Qua mốc 640px khi đang mở: hình thức cũ bị gỡ nên menu tự đóng, Radix gỡ
// khoá cuộn / lớp phủ khi unmount; `key` bắt buộc đổi cây để không giữ trạng thái mở.
export function UserMenu({ user }: { user: CurrentUser }) {
  const narrow = useMediaQuery(NARROW_QUERY);
  return narrow ? (
    <AccountDrawer key="drawer" user={user} />
  ) : (
    <AccountDropdown key="dropdown" user={user} />
  );
}
