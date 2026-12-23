import Link from "next/link";
import { siteConfig } from "@/lib/site";
import { Logo } from "@/components/brand/logo";
import { UserNav } from "@/features/auth/components/user-nav";
import { HeaderThemeToggle } from "./header-theme-toggle";
import { SiteWidthFrame } from "./site-width-frame";

// Thanh điều hướng chung. Phần tài khoản (UserNav) là client component. Khổ ngang theo khu vực
// (SiteWidthFrame): tới 1280px ở trang công khai, tới 1920px ở /admin, /staff, /account.
export function SiteHeader() {
  return (
    <header data-season-slot="nav" className="relative border-b bg-background">
      <SiteWidthFrame
        as="nav"
        aria-label="Điều hướng chính"
        className="flex h-14 items-center justify-between gap-3"
      >
        <Link
          href="/"
          aria-label={siteConfig.name}
          className="flex min-h-11 min-w-0 items-center rounded-md focus-ring"
        >
          <Logo compact />
        </Link>
        <div className="flex items-center gap-1">
          {/* Ô trống cho nút "Tìm nhanh" (QuickSearchRoot đưa vào bằng portal, chỉ Quản lý / Nhân viên).
              Trang công khai để trống nên không thêm JS (ux-power BR-19). */}
          <div id="header-actions" className="flex items-center empty:hidden" />
          <HeaderThemeToggle />
          <UserNav />
        </div>
      </SiteWidthFrame>
    </header>
  );
}
