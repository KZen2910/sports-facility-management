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
import { Skeleton } from "@/components/ui/skeleton";
import { useLogout, useMe } from "../hooks";
import { menuItemsFor } from "../nav";

const ROLE_LABEL = { CUSTOMER: "Khách hàng", STAFF: "Nhân viên", ADMIN: "Quản lý" } as const;

/**
 * Phần bên phải thanh điều hướng. Chạy ở trình duyệt (useMe) để header chung không bắt mọi trang
 * phải render động: trang công khai vẫn tĩnh / ISR được.
 */
export function UserNav() {
  const me = useMe();
  const logout = useLogout();

  if (me.isPending) {
    return <Skeleton className="h-9 w-28" aria-label="Đang tải thông tin tài khoản" />;
  }

  // Chưa đăng nhập, hoặc không hỏi được API (header không chặn trang, chỉ hiện nút đăng nhập).
  if (!me.data) {
    return (
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/login">Đăng nhập</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/register">Đăng ký</Link>
        </Button>
      </div>
    );
  }

  const user = me.data;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="max-w-[60vw] sm:max-w-xs">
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
            <Link href={item.href}>{item.label}</Link>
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
