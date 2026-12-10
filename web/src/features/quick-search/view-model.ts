import { formatBookingCode } from "@/lib/format";
import type { Role } from "@/lib/roles";
import {
  STAFF_RECENT_HREF,
  bookingHref,
  customerHref,
  seeAllHref,
  venueHref,
} from "./destinations";
import type { CatalogEffect, CatalogItem } from "./catalog";
import type { RecentItem } from "./recent";
import type { BookingHit, Group, PersonHit, QuickSearchData, VenueHit } from "./types";

// Mô hình hiển thị của khung Tìm nhanh: gộp kết quả máy chủ + danh mục + "Gần đây" thành các nhóm theo
// đúng thứ tự thiết kế (design ux-power 4.2): Gần đây (ô trống) → Đơn → Khách hàng → Nhân viên → Cụm sân
// → Trang → Hành động. Hàm THUẦN (không React) nên test được từng nhánh.

export type SearchRole = Extract<Role, "ADMIN" | "STAFF">;

export type Row =
  | { kind: "booking"; value: string; href: string; recent: RecentItem; hit: BookingHit }
  | { kind: "customer"; value: string; href: string; recent: RecentItem; hit: PersonHit }
  | { kind: "staff"; value: string; href: string; recent: RecentItem; hit: PersonHit }
  | { kind: "venue"; value: string; href: string; recent: RecentItem; hit: VenueHit }
  | {
      kind: "page" | "action";
      value: string;
      href: string;
      /** null: mục không mở trang (chạy hiệu ứng) nên không lưu vào "Gần đây". */
      recent: RecentItem | null;
      label: string;
      effect?: CatalogEffect;
    }
  | { kind: "recent"; value: string; href: string; recent: RecentItem; label: string }
  | { kind: "seeAll"; value: string; href: string; recent: null; label: string };

export type GroupModel = {
  id: string;
  heading: string;
  rows: Row[];
  /** Còn kết quả mà không có trang danh sách để mở (đơn của Nhân viên): chỉ nhắc gõ cụ thể hơn. */
  moreHint: boolean;
};

export const SEE_ALL_LABEL = "Xem tất cả kết quả";

type Input = {
  role: SearchRole;
  /** Chuỗi đã chuẩn hoá mà API đang trả kết quả cho (dùng làm tham số `q` của "Xem tất cả"). */
  q: string;
  data: QuickSearchData | undefined;
  pages: readonly CatalogItem[];
  actions: readonly CatalogItem[];
  /** Chỉ truyền khi ô tìm trống. */
  recent: readonly RecentItem[];
};

const bookingRecent = (id: number, href: string): RecentItem => ({
  type: "booking",
  id: String(id),
  label: `Đơn ${formatBookingCode(id)}`,
  href,
});

const seeAll = (id: string, href: string): Row => ({
  kind: "seeAll",
  value: `see-all-${id}`,
  href,
  recent: null,
  label: SEE_ALL_LABEL,
});

function catalogRows(items: readonly CatalogItem[]): Row[] {
  return items.map((item) => ({
    kind: item.kind,
    value: `${item.kind}-${item.id}`,
    href: item.href,
    label: item.label,
    ...(item.effect ? { effect: item.effect } : {}),
    recent: item.effect
      ? null
      : { type: item.kind, id: item.id, label: item.label, href: item.href },
  }));
}

function recentGroup(recent: readonly RecentItem[]): GroupModel {
  return {
    id: "recent",
    heading: "Gần đây",
    moreHint: false,
    rows: recent.map((item) => ({
      kind: "recent",
      value: `recent-${item.type}-${item.id}`,
      href: item.href,
      label: item.label,
      recent: item,
    })),
  };
}

function bookingsGroup(role: SearchRole, group: Group<BookingHit>): GroupModel {
  // Khớp đúng mã đơn đứng đầu nhóm (sort ổn định: thứ tự còn lại do máy chủ quyết định)
  const hits = [...group.items].sort(
    (a, b) => Number(b.matchedBy === "code") - Number(a.matchedBy === "code"),
  );
  return {
    id: "bookings",
    heading: "Đơn",
    moreHint: group.hasMore,
    rows: hits.map((hit) => {
      const href = bookingHref(role, hit);
      return {
        kind: "booking",
        value: `booking-${hit.id}`,
        href,
        recent: bookingRecent(hit.id, href),
        hit,
      };
    }),
  };
}

function customersGroup(q: string, group: Group<PersonHit>): GroupModel {
  const rows: Row[] = group.items.map((hit) => {
    const href = customerHref(hit);
    return {
      kind: "customer",
      value: `customer-${hit.id}`,
      href,
      recent: { type: "customer", id: String(hit.id), label: `Khách hàng #${hit.id}`, href },
      hit,
    };
  });
  if (group.hasMore) rows.push(seeAll("customers", seeAllHref("customers", q)));
  return { id: "customers", heading: "Khách hàng", moreHint: false, rows };
}

function staffGroup(q: string, group: Group<PersonHit>): GroupModel {
  const rows: Row[] = group.items.map((hit) => ({
    kind: "staff",
    value: `staff-${hit.id}`,
    // Mở danh sách đã lọc bằng chuỗi vừa gõ, nhưng "Gần đây" chỉ lưu /admin/staff (chuỗi có thể là SĐT / email)
    href: seeAllHref("staff", q),
    recent: {
      type: "staff",
      id: String(hit.id),
      label: `Nhân viên #${hit.id}`,
      href: STAFF_RECENT_HREF,
    },
    hit,
  }));
  if (group.hasMore) rows.push(seeAll("staff", seeAllHref("staff", q)));
  return { id: "staff", heading: "Nhân viên", moreHint: false, rows };
}

function venuesGroup(role: SearchRole, q: string, group: Group<VenueHit>): GroupModel {
  const rows: Row[] = group.items.map((hit) => {
    const href = venueHref(role, hit);
    return {
      kind: "venue",
      value: `venue-${hit.id}`,
      href,
      recent: { type: "venue", id: String(hit.id), label: hit.name, href },
      hit,
    };
  });
  // Nhân viên không có trang danh sách cụm: chỉ Quản lý có "Xem tất cả"
  if (group.hasMore && role === "ADMIN") rows.push(seeAll("venues", seeAllHref("venues", q)));
  return { id: "venues", heading: "Cụm sân", moreHint: false, rows };
}

export function buildGroups({ role, q, data, pages, actions, recent }: Input): GroupModel[] {
  const groups: (GroupModel | null)[] = [recentGroup(recent)];
  if (data) {
    groups.push(
      bookingsGroup(role, data.bookings),
      data.customers ? customersGroup(q, data.customers) : null,
      data.staff ? staffGroup(q, data.staff) : null,
      venuesGroup(role, q, data.venues),
    );
  }
  groups.push(
    { id: "pages", heading: "Trang", moreHint: false, rows: catalogRows(pages) },
    { id: "actions", heading: "Hành động", moreHint: false, rows: catalogRows(actions) },
  );
  return groups.filter((group): group is GroupModel => group !== null && group.rows.length > 0);
}

/** Số kết quả thật (không tính "Xem tất cả") – câu đọc cho trình đọc màn hình. */
export const countResults = (groups: readonly GroupModel[]): number =>
  groups.reduce((sum, group) => sum + group.rows.filter((row) => row.kind !== "seeAll").length, 0);
