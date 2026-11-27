import Link from "next/link";
import { CalendarDays, ClipboardList, Plus } from "lucide-react";
import { ADMIN_BOOKINGS_PATH } from "@/features/admin-bookings/search-params";
import { calendarHref } from "@/features/admin-bookings/calendar";
import { CREATE_TASK_HREF, upcomingAllHref } from "../search-params";
import { DashboardCard } from "./block-states";

// Lối tắt hành động dưới 1024px (wave2 điểm 4): từ 1024px menu trái đã hiện nên khối ẩn (`lg:hidden`).
// "Truy cập nhanh" cũ (7 link trùng menu) đổi thành 3 việc hay làm: thêm việc, đơn hôm nay, lịch tổng.
// "Đơn hôm nay" cần ngày VN của API (today.date); chưa tải xong thì mở danh sách đơn không lọc ngày.

type Props = { today: string | undefined; venueId: number | null };

const ACTION =
  "flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export function QuickLinks({ today, venueId }: Props) {
  const links = [
    { href: CREATE_TASK_HREF, label: "Thêm việc", Icon: Plus },
    {
      href: today ? upcomingAllHref(today, venueId) : ADMIN_BOOKINGS_PATH,
      label: "Đơn hôm nay",
      Icon: ClipboardList,
    },
    { href: calendarHref({ venueId, week: null }), label: "Lịch tổng", Icon: CalendarDays },
  ];
  return (
    <div className="lg:hidden" data-testid="quick-links">
      <DashboardCard id="quick-links" title="Lối tắt">
        <ul className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
          {links.map(({ href, label, Icon }) => (
            <li key={label}>
              <Link href={href} className={ACTION}>
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </DashboardCard>
    </div>
  );
}
