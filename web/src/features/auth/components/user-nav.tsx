"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { useMe } from "../hooks";
import { loginLinkFrom } from "./auth-link";

function NavSkeleton() {
  return (
    <div role="status">
      <Skeleton className="h-9 w-28" />
      <span className="sr-only">Đang tải thông tin tài khoản</span>
    </div>
  );
}

/** Menu đã đăng nhập tải sau (chunk riêng): khách chưa đăng nhập không tải Radix DropdownMenu. */
const UserMenu = dynamic(() => import("./user-menu").then((mod) => mod.UserMenu), {
  ssr: false,
  loading: NavSkeleton,
});

/**
 * Phần bên phải thanh điều hướng. Chạy ở trình duyệt (useMe) để header chung không bắt mọi trang
 * phải render động: trang công khai vẫn tĩnh / ISR được.
 */
export function UserNav() {
  const me = useMe();
  const pathname = usePathname();

  if (me.isPending) return <NavSkeleton />;

  // Chưa đăng nhập, hoặc không hỏi được API (header không chặn trang, chỉ hiện nút đăng nhập).
  if (!me.data) {
    return (
      <div className="flex items-center gap-1 sm:gap-2">
        {/* Dưới 640px bớt đệm ngang để logo, nút Sáng / Tối và hai nút này vừa 375px */}
        <Button asChild variant="ghost" size="sm" className={cn(TOUCH_TARGET, "max-sm:px-2")}>
          <Link href={loginLinkFrom(pathname)}>Đăng nhập</Link>
        </Button>
        <Button asChild size="sm" className={cn(TOUCH_TARGET, "max-sm:px-2.5")}>
          <Link href="/register">Đăng ký</Link>
        </Button>
      </div>
    );
  }

  // Chuông thông báo nằm trước menu tài khoản; chỉ render khi đã đăng nhập (chunk riêng, nạp lười).
  return (
    <>
      <NotificationBell role={me.data.role} />
      <UserMenu user={me.data} />
    </>
  );
}
