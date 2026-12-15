"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// Thanh tab "Thống kê" / "Chi phí" (design 4, Q1): hai trang riêng, đổi bằng URL. Tab đang mở có
// aria-current="page"; vùng bấm cao tối thiểu 44px.

const TABS = [
  { href: "/admin/analytics", label: "Thống kê" },
  { href: "/admin/analytics/expenses", label: "Chi phí" },
] as const;

export function AnalyticsTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Thống kê và chi phí" className="px-4 pt-4 lg:px-8 lg:pt-6">
      <ul className="flex gap-1 border-b">
        {TABS.map((tab) => {
          const active =
            tab.href === "/admin/analytics" ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium focus-ring",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
