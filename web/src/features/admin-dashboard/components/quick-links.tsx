import Link from "next/link";
import { adminNavIcon } from "@/components/layout/admin/nav-icons";
import { ADMIN_NAV } from "@/components/layout/admin/nav-items";
import { DashboardCard } from "./block-states";

// "Truy cập nhanh" (AC-05.2): 7 link tới các trang quản trị, chữ + icon lấy từ menu ADMIN_NAV (không
// có "Tổng quan"), thứ tự theo Figma. Cao 44px ở mọi khổ, lưới 2 cột.

const ORDER = [
  "/admin/bookings",
  "/admin/calendar",
  "/admin/tasks",
  "/admin/venues",
  "/admin/pricing",
  "/admin/staff",
  "/admin/customers",
];

export const QUICK_LINKS = ORDER.flatMap((href) => {
  const item = ADMIN_NAV.find((nav) => nav.href === href && !nav.comingSoon);
  return item ? [item] : [];
});

export function QuickLinks() {
  return (
    <DashboardCard id="quick-links" title="Truy cập nhanh">
      <ul className="grid grid-cols-2 gap-2">
        {QUICK_LINKS.map((item) => {
          const Icon = adminNavIcon(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </DashboardCard>
  );
}
