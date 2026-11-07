import { listVenuesQuery, type VenueStatusFilter } from "@/lib/validation/venues";

// Menu khu vực quản trị (BR-01, AC-01.1, AC-01.2) và tham số danh sách cụm sân trên URL (BR-12).

export type AdminNavItem = {
  href: string;
  label: string;
  /** Mục chưa làm: hiện mờ, nhãn "Sắp có", không phải link (Q8). */
  comingSoon?: boolean;
};

/** Đủ 8 mục theo mục 3 docs/plan.md. Mục có trang thật bỏ `comingSoon` khi làm xong. */
export const ADMIN_NAV: readonly AdminNavItem[] = [
  { href: "/admin", label: "Tổng quan" },
  { href: "/admin/venues", label: "Cụm sân" },
  { href: "/admin/pricing", label: "Bảng giá", comingSoon: true },
  { href: "/admin/bookings", label: "Đơn đặt sân", comingSoon: true },
  { href: "/admin/calendar", label: "Lịch tổng", comingSoon: true },
  { href: "/admin/tasks", label: "Công việc", comingSoon: true },
  { href: "/admin/staff", label: "Nhân viên", comingSoon: true },
  { href: "/admin/customers", label: "Khách hàng", comingSoon: true },
];

/**
 * Mục đang mở: "/admin" chỉ khớp đúng trang Tổng quan; mục khác khớp cả trang con
 * ("/admin/venues/12" → "Cụm sân") nhưng không khớp "/admin/venuesx".
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Mục đang mở theo đường dẫn, hoặc undefined. */
export const activeNavItem = (pathname: string): AdminNavItem | undefined =>
  ADMIN_NAV.find((item) => !item.comingSoon && isNavItemActive(pathname, item.href));

export type VenueListState = { q: string; status: VenueStatusFilter; page: number };

type SearchParamsLike = { get(name: string): string | null };

/**
 * Đọc bộ lọc danh sách cụm sân từ URL. Giá trị sai (người dùng sửa tay URL) thì dùng mặc định
 * của riêng ô đó, không báo lỗi: "Tất cả", trang 1, không tìm.
 */
export function readVenueListState(params: SearchParamsLike): VenueListState {
  const { shape } = listVenuesQuery;
  const read = <T>(
    schema: { safeParse(v: unknown): { success: boolean; data?: T } },
    key: string,
  ) => {
    const result = schema.safeParse(params.get(key) ?? undefined);
    return result.success ? result.data : undefined;
  };
  return {
    q: read(shape.q, "q") ?? "",
    status: read(shape.status, "status") ?? "all",
    page: read(shape.page, "page") ?? 1,
  };
}

/** Chuỗi query của danh sách cụm sân, bỏ giá trị mặc định cho URL gọn. */
export function venueListSearch(state: Partial<VenueListState> & { tab?: "sports" }): string {
  const search = new URLSearchParams();
  if (state.tab) search.set("tab", state.tab);
  if (state.q) search.set("q", state.q);
  if (state.status && state.status !== "all") search.set("status", state.status);
  if (state.page && state.page > 1) search.set("page", String(state.page));
  const text = search.toString();
  return text ? `?${text}` : "";
}
