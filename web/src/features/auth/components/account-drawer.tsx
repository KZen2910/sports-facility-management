"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { UserAvatar } from "@/components/user-avatar";
import type { CurrentUser } from "../types";
import { AccountBadge } from "./account-badge";
import { useAccountMenu } from "./account-menu-items";
import { AccountTrigger } from "./account-trigger";

/**
 * Ngăn kéo tài khoản cho màn < 640px (Radix Dialog: role="dialog", focus trap, khoá cuộn, Esc / bấm
 * lớp phủ đóng). Trượt từ cạnh phải 250ms, đóng 200ms; giảm chuyển động thì hiện / ẩn tức thì.
 * Chỉ ghi đè lớp ở đây, không đổi sheet.tsx (Sheet của admin giữ hành vi cũ).
 */
export function AccountDrawer({ user }: { user: CurrentUser }) {
  const { items, logout, roleLine, logoutLabel } = useAccountMenu(user);
  const [open, setOpen] = useState(false);
  // Đóng vì chọn link: để RouteTransition đưa focus vào h1 trang mới thay vì trả về nút tài khoản
  const closedByNavigation = useRef(false);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) closedByNavigation.current = false;
        setOpen(next);
      }}
    >
      <SheetTrigger asChild>
        <AccountTrigger user={user} />
      </SheetTrigger>
      <SheetContent
        side="right"
        aria-modal="true"
        className="gap-0 data-[side=right]:w-[85vw] data-[side=right]:max-w-80 data-[side=right]:data-open:slide-in-from-right-full data-[side=right]:data-open:duration-250 data-[side=right]:data-closed:slide-out-to-right-full data-[side=right]:data-closed:duration-200 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"
        onCloseAutoFocus={(event) => {
          if (closedByNavigation.current) event.preventDefault();
          closedByNavigation.current = false;
        }}
      >
        <SheetHeader className="pr-14">
          <SheetTitle>Tài khoản</SheetTitle>
          <div className="flex items-center gap-3 pt-2">
            <UserAvatar user={user} size={32} />
            <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
          </div>
          <SheetDescription className="truncate">{roleLine}</SheetDescription>
        </SheetHeader>

        <nav aria-label="Tài khoản" className="px-2">
          <ul className="flex flex-col gap-0.5">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => {
                    closedByNavigation.current = true;
                    setOpen(false);
                  }}
                  className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-muted focus-ring"
                >
                  {item.label}
                  <AccountBadge item={item} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-3 flex min-h-11 items-center justify-between gap-3 px-5">
          <span aria-hidden="true" className="text-sm font-medium">
            Giao diện tối
          </span>
          <ThemeToggle className="tt-lg" />
        </div>

        <Separator className="my-3" />
        <div className="px-2 pb-4">
          <Button
            type="button"
            variant="ghost"
            // red-800 / red-200 thay cho text-destructive (≈ 4,0:1, không đủ AA trên nền popover): cùng lý do biến thể destructive của Button
            className="h-11 w-full justify-start gap-2 px-3 text-red-800 hover:text-red-800 dark:text-red-200 dark:hover:text-red-200"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            <LogOut aria-hidden="true" />
            {logoutLabel}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
