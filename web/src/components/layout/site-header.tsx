import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { siteConfig } from "@/lib/site";

// Thanh điều hướng chung. Nút đăng nhập / menu người dùng thêm ở phần giao diện auth (bước 1).
export function SiteHeader() {
  return (
    <header className="border-b bg-background">
      <nav
        aria-label="Điều hướng chính"
        className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4"
      >
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <CalendarCheck className="size-5 text-primary" aria-hidden="true" />
          <span>{siteConfig.name}</span>
        </Link>
      </nav>
    </header>
  );
}
