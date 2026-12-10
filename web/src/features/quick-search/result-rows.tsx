import {
  CalendarDays,
  Clock,
  Compass,
  MapPin,
  UserCog,
  UserRound,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { BOOKING_STATUS } from "@/features/my-bookings/status";
import { formatBookingCode, formatPhone, formatTimeRange, formatWeekdayDateOf } from "@/lib/format";
import type { Row } from "./view-model";
import type { BookingHit, PersonHit, VenueHit } from "./types";

// Nội dung từng dòng kết quả (chỉ hiển thị; chọn dòng do CommandItem ở quick-search-dialog xử lý).
// Mọi ngày, giờ, SĐT đi qua lib/format.ts. Dòng `masked` hiện chuỗi máy chủ đã che + nhãn demo.

export const DEMO_MASKED_LABEL = "Đã ẩn trên bản demo";

const ICONS: Record<Row["kind"], LucideIcon> = {
  booking: CalendarDays,
  customer: UserRound,
  staff: UserCog,
  venue: MapPin,
  page: Compass,
  action: Zap,
  recent: Clock,
  seeAll: Compass,
};

export function RowIcon({ kind }: { kind: Row["kind"] }) {
  const Icon = ICONS[kind];
  return <Icon aria-hidden="true" className="text-muted-foreground" />;
}

/** Một khối hai dòng: tiêu đề, dòng phụ mờ hơn. Cắt chữ dài thay vì làm vỡ bố cục 375px. */
function TwoLines({ title, detail }: { title: React.ReactNode; detail?: React.ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate font-medium">{title}</span>
      {detail ? <span className="truncate text-xs text-muted-foreground">{detail}</span> : null}
    </span>
  );
}

export function BookingRowContent({ hit }: { hit: BookingHit }) {
  const status = BOOKING_STATUS[hit.status];
  const phone = hit.customerPhone ? ` · ${formatPhone(hit.customerPhone)}` : "";
  return (
    <>
      <TwoLines
        title={`${formatBookingCode(hit.id)} · ${hit.customerName}`}
        detail={`${hit.courtName} – ${hit.venue.name} · ${formatWeekdayDateOf(hit.startAt)} ${formatTimeRange(hit.startAt, hit.endAt)}${phone}`}
      />
      <span className="shrink-0 text-xs text-muted-foreground">{status.label}</span>
    </>
  );
}

export function PersonRowContent({ hit }: { hit: PersonHit }) {
  const contact = [
    hit.phone ? formatPhone(hit.phone) : null,
    // Máy chủ chỉ trả email khi khớp theo email (BR-03); còn lại là null
    hit.matchedBy === "email" ? hit.email : null,
    hit.masked ? DEMO_MASKED_LABEL : null,
  ].filter((part): part is string => part !== null && part !== "");
  return (
    <>
      <TwoLines title={hit.name} detail={contact.join(" · ")} />
      {hit.isActive ? null : (
        <span className="shrink-0 text-xs text-muted-foreground">Đã ngừng</span>
      )}
    </>
  );
}

export function VenueRowContent({ hit }: { hit: VenueHit }) {
  return (
    <>
      <TwoLines title={hit.name} />
      {hit.isActive ? null : (
        <span className="shrink-0 text-xs text-muted-foreground">Ngừng hoạt động</span>
      )}
    </>
  );
}

export function LabelRowContent({ label }: { label: string }) {
  return <TwoLines title={label} />;
}
