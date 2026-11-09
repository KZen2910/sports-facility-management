"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  MapPin,
  ReceiptText,
  Tags,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, isNavItemActive } from "./nav-items";

const ICONS: Record<string, LucideIcon> = {
  "/admin": LayoutDashboard,
  "/admin/venues": MapPin,
  "/admin/pricing": Tags,
  "/admin/bookings": ReceiptText,
  "/admin/calendar": CalendarDays,
  "/admin/tasks": ClipboardList,
  "/admin/staff": UserCog,
  "/admin/customers": Users,
};

const itemClass =
  "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors";

/**
 * Menu khu vực quản trị (AC-01.1, AC-01.2). Mục đang mở có aria-current="page".
 * Mục chưa làm là <span aria-disabled> kèm nhãn "Sắp có", không bấm được (Q8).
 */
export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Menu quản trị">
      <ul className="flex flex-col gap-1">
        {ADMIN_NAV.map((item) => {
          const Icon = ICONS[item.href] ?? LayoutDashboard;
          if (item.comingSoon) {
            return (
              <li key={item.href}>
                <span aria-disabled="true" className={cn(itemClass, "text-muted-foreground/70")}>
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">{item.label}</span>
                  <span className="rounded-full border px-2 py-0.5 text-xs font-normal">
                    Sắp có
                  </span>
                </span>
              </li>
            );
          }
          const active = isNavItemActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
                className={cn(
                  itemClass,
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
