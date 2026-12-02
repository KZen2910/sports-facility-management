"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMe } from "@/features/auth/hooks";
import { badgeText, useStaffUnread } from "@/features/live-chat/unread-store";
import { cn } from "@/lib/utils";
import {
  BOTTOM_NAV_SLOTS,
  activeBottomNavHref,
  bottomNavItemsFor,
  isBottomNavVisible,
} from "./bottom-nav-items";

/** Chiều cao thanh đáy: 56px + vùng an toàn của tai thỏ / thanh cử chỉ. */
const HEIGHT = "h-[calc(3.5rem+env(safe-area-inset-bottom))]";

/**
 * Thanh điều hướng đáy cho điện thoại (dưới md), theo vai trò (đợt 4, mục 4.1). Đặt SAU chân trang
 * trong layout gốc: thanh `fixed`, kèm một khối đệm cùng chiều cao nằm trong luồng để không che nút
 * cuối trang và chân trang. Khi đang hỏi API "đã đăng nhập chưa" vẫn giữ chỗ cùng chiều cao (khung
 * xám 3 mục) nên bố cục không nhảy. Quản lý, /booking, /login, /register: không hiện, không đệm.
 */
export function BottomNav() {
  const pathname = usePathname();
  const me = useMe();
  const role = me.data?.role ?? null;
  const inboxUnread = useStaffUnread();

  if (!isBottomNavVisible(pathname, role)) return null;

  const items = bottomNavItemsFor(role);
  const active = activeBottomNavHref(pathname, items);

  return (
    <>
      <div aria-hidden="true" className={cn("shrink-0 md:hidden", HEIGHT)} />
      <nav
        aria-label="Điều hướng nhanh"
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden",
          HEIGHT,
        )}
      >
        {me.isPending ? (
          <ul aria-hidden="true" className="grid h-14 grid-cols-3">
            {Array.from({ length: BOTTOM_NAV_SLOTS }, (_, index) => (
              <li key={index} className="flex flex-col items-center justify-center gap-1">
                <span className="size-5 animate-pulse rounded bg-muted" />
                <span className="h-3 w-12 animate-pulse rounded bg-muted" />
              </li>
            ))}
          </ul>
        ) : (
          <ul className={cn("grid h-14", items.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
            {items.map((item) => {
              const isActive = item.href === active;
              const Icon = item.icon;
              return (
                <li key={item.label} className="min-w-0">
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "focus-ring relative flex h-full min-h-11 flex-col items-center justify-center gap-0.5 px-1 text-xs",
                      isActive
                        ? "font-semibold text-primary before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:rounded-full before:bg-primary"
                        : "font-medium text-muted-foreground active:bg-muted",
                    )}
                  >
                    <span className="relative">
                      <Icon className="size-5" aria-hidden="true" />
                      {item.href === "/staff/inbox" && inboxUnread > 0 ? (
                        <span className="absolute -top-1.5 left-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.65rem] font-bold text-primary-foreground">
                          <span aria-hidden="true">{badgeText(inboxUnread)}</span>
                          <span className="sr-only">{inboxUnread} cuộc chưa đọc</span>
                        </span>
                      ) : null}
                    </span>
                    <span className="max-w-full truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </>
  );
}
