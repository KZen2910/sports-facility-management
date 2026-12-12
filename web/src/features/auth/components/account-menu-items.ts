"use client";

import { ROLE_LABEL } from "@/lib/roles";
import { badgeText, useStaffUnread } from "@/features/live-chat/unread-store";
import { useLogout } from "../hooks";
import { menuItemsFor, type NavItem } from "../nav";
import type { CurrentUser } from "../types";

export type AccountMenuItem = NavItem & {
  /** Số cuộc chưa đọc (chỉ "Hộp thư"); 0 = không có huy hiệu */
  badge: number;
  badgeLabel: string;
};

/** Dữ liệu chung của menu tài khoản (dropdown và ngăn kéo cùng dùng, hành vi giống hệt nhau). */
export function useAccountMenu(user: CurrentUser) {
  const logout = useLogout();
  const inboxUnread = useStaffUnread();
  const items: AccountMenuItem[] = menuItemsFor(user.role).map((item) => {
    const badge = item.href === "/staff/inbox" && inboxUnread > 0 ? inboxUnread : 0;
    return { ...item, badge, badgeLabel: badge > 0 ? badgeText(badge) : "" };
  });
  return {
    items,
    logout,
    roleLine: `${ROLE_LABEL[user.role]} · ${user.email}`,
    logoutLabel: logout.isPending ? "Đang đăng xuất..." : "Đăng xuất",
  };
}
