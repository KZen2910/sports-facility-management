"use client";

import Link from "next/link";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABEL } from "@/lib/roles";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { badgeText, useStaffUnread } from "@/features/live-chat/unread-store";
import { useLogout } from "../hooks";
import { menuItemsFor } from "../nav";
import type { CurrentUser } from "../types";

// Menu tài khoản khi đã đăng nhập (Radix DropdownMenu). Tách khỏi UserNav và tải sau (next/dynamic)
// để khách chưa đăng nhập – phần lớn lượt xem trang công khai – không phải tải / hydrate Radix
// DropdownMenu (bước 14, Lighthouse Mobile).
export function UserMenu({ user }: { user: CurrentUser }) {
  const logout = useLogout();
  const inboxUnread = useStaffUnread();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className={cn("max-w-[40vw] sm:max-w-xs", TOUCH_TARGET)}>
          <UserRound aria-hidden="true" />
          {/* React tự escape chuỗi: tên có thẻ HTML vẫn hiện nguyên văn (TC-229) */}
          <span className="truncate">{user.name}</span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate">{user.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">
            {ROLE_LABEL[user.role]} · {user.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {menuItemsFor(user.role).map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <Link href={item.href}>
              {item.label}
              {item.href === "/staff/inbox" && inboxUnread > 0 ? (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                  <span aria-hidden="true">{badgeText(inboxUnread)}</span>
                  <span className="sr-only">{inboxUnread} cuộc chưa đọc</span>
                </span>
              ) : null}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={logout.isPending}
          onSelect={(event) => {
            event.preventDefault();
            logout.mutate();
          }}
        >
          <LogOut aria-hidden="true" />
          {logout.isPending ? "Đang đăng xuất..." : "Đăng xuất"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
