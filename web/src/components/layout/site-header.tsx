import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { UserNav } from "@/features/auth/components/user-nav";
import { siteConfig } from "@/lib/site";

// Thanh điều hướng chung. Phần tài khoản (UserNav) là client component.
export function SiteHeader() {
  return (
    <header className="border-b bg-background">
      <nav
        aria-label="Điều hướng chính"
        className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4"
      >
        <Link
          href="/"
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <CalendarCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{siteConfig.name}</span>
        </Link>
        <UserNav />
      </nav>
    </header>
  );
}
