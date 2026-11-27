import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { UserNav } from "@/features/auth/components/user-nav";
import { siteConfig } from "@/lib/site";
import { SiteWidthFrame } from "./site-width-frame";

// Thanh điều hướng chung. Phần tài khoản (UserNav) là client component. Khổ ngang theo khu vực
// (SiteWidthFrame): tới 1280px ở trang công khai, tới 1920px ở /admin, /staff, /account.
export function SiteHeader() {
  return (
    <header className="border-b bg-background">
      <SiteWidthFrame
        as="nav"
        aria-label="Điều hướng chính"
        className="flex h-14 items-center justify-between gap-3"
      >
        <Link
          href="/"
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <CalendarCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{siteConfig.name}</span>
        </Link>
        <UserNav />
      </SiteWidthFrame>
    </header>
  );
}
