import { foldVi } from "@/lib/text";
import type { Role } from "@/lib/roles";

// Danh mục "Trang" và "Hành động" của khung Tìm nhanh (design ux-power 4.2, BR-04). Mỗi mục CHỈ điều
// hướng (href), không có hành động ghi (huỷ, check-in, xoá): thao tác thật vẫn qua màn hình có hộp xác
// nhận. Lọc ngay trong trình duyệt bằng foldVi (bỏ dấu, đ → d), không gọi API. Quyền thật do API và
// AreaGate kiểm; danh mục chỉ để Nhân viên không thấy lối vào /admin/* (BR-02).

export type CatalogKind = "page" | "action";

/** Hiệu ứng thay cho điều hướng: "tour" = bắt đầu bài hướng dẫn chính của vai trò (href để trống). */
export type CatalogEffect = "tour";

export type CatalogItem = {
  id: string;
  kind: CatalogKind;
  label: string;
  /** Từ khoá phụ (không dấu cũng được): "gia" tìm ra "Bảng giá". */
  keywords: readonly string[];
  href: string;
  roles: readonly Role[];
  effect?: CatalogEffect;
};

const BOTH: readonly Role[] = ["ADMIN", "STAFF"];
const ADMIN_ONLY: readonly Role[] = ["ADMIN"];

export const CATALOG: readonly CatalogItem[] = [
  {
    id: "p-admin",
    kind: "page",
    label: "Tổng quan",
    keywords: ["dashboard", "doanh thu", "thong ke"],
    href: "/admin",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-venues",
    kind: "page",
    label: "Cụm sân",
    keywords: ["san con", "mon the thao", "venue"],
    href: "/admin/venues",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-pricing",
    kind: "page",
    label: "Bảng giá",
    keywords: ["gia", "khung gio", "pricing"],
    href: "/admin/pricing",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-bookings",
    kind: "page",
    label: "Đơn đặt sân",
    keywords: ["booking", "don"],
    href: "/admin/bookings",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-calendar",
    kind: "page",
    label: "Lịch tổng",
    keywords: ["lich tuan", "calendar"],
    href: "/admin/calendar",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-tasks",
    kind: "page",
    label: "Công việc",
    keywords: ["kanban", "giao viec", "task"],
    href: "/admin/tasks",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-staff-list",
    kind: "page",
    label: "Nhân viên",
    keywords: ["staff", "gan cum san"],
    href: "/admin/staff",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-customers",
    kind: "page",
    label: "Khách hàng",
    keywords: ["customer", "lich su dat"],
    href: "/admin/customers",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-import",
    kind: "page",
    label: "Nhập đơn từ Excel",
    keywords: ["import", "xlsx"],
    href: "/admin/import",
    roles: ADMIN_ONLY,
  },
  {
    id: "p-schedule",
    kind: "page",
    label: "Lịch sân hôm nay",
    keywords: ["check-in", "check in", "hom nay"],
    href: "/staff",
    roles: BOTH,
  },
  {
    id: "p-inbox",
    kind: "page",
    label: "Hộp thư",
    keywords: ["tin nhan", "chat"],
    href: "/staff/inbox",
    roles: BOTH,
  },
  {
    id: "p-my-tasks",
    kind: "page",
    label: "Việc của tôi",
    keywords: ["cong viec", "task"],
    href: "/staff/tasks",
    roles: BOTH,
  },
  {
    id: "p-account",
    kind: "page",
    label: "Hồ sơ",
    keywords: ["tai khoan", "mat khau", "doi thong tin"],
    href: "/account",
    roles: BOTH,
  },

  {
    id: "a-scan",
    kind: "action",
    label: "Quét mã check-in",
    keywords: ["qr", "nhan san"],
    href: "/staff/scan",
    roles: BOTH,
  },
  {
    id: "a-new-venue",
    kind: "action",
    label: "Thêm cụm sân",
    keywords: ["tao cum san moi"],
    href: "/admin/venues/new",
    roles: ADMIN_ONLY,
  },
  {
    id: "a-new-staff",
    kind: "action",
    label: "Thêm nhân viên",
    keywords: ["tao tai khoan", "nhan vien moi", "staff"],
    href: "/admin/staff?create=1",
    roles: ADMIN_ONLY,
  },
  {
    id: "a-export",
    kind: "action",
    label: "Xuất báo cáo Excel",
    keywords: ["xlsx", "bao cao", "export", "tai file"],
    href: "/admin?export=1",
    roles: ADMIN_ONLY,
  },
  {
    id: "a-sports",
    kind: "action",
    label: "Quản lý môn thể thao",
    keywords: ["bong da", "pickleball", "cau long"],
    href: "/admin/venues?tab=sports",
    roles: ADMIN_ONLY,
  },
  {
    id: "a-pending",
    kind: "action",
    label: "Xem đơn chờ xác nhận",
    keywords: ["pending", "cho duyet"],
    href: "/admin/bookings?status=PENDING",
    roles: ADMIN_ONLY,
  },
  {
    id: "a-cancelled",
    kind: "action",
    label: "Xem đơn đã huỷ",
    keywords: ["huy don", "cancelled"],
    href: "/admin/bookings?status=CANCELLED",
    roles: ADMIN_ONLY,
  },
  {
    id: "a-tour",
    kind: "action",
    label: "Mở hướng dẫn sử dụng",
    keywords: ["huong dan", "tro giup", "tour", "help"],
    href: "",
    roles: BOTH,
    effect: "tour",
  },
];

/** Số dòng tối đa mỗi nhóm khi đã gõ chữ (ô trống thì hiện đủ để duyệt). */
export const CATALOG_LIMIT = 5;

/** Mục dành cho vai trò này, theo thứ tự khai báo. Vai trò khác ADMIN / STAFF (khách) → rỗng. */
export const catalogFor = (role: Role | null, kind: CatalogKind): CatalogItem[] =>
  role === null ? [] : CATALOG.filter((item) => item.kind === kind && item.roles.includes(role));

/**
 * Lọc theo chữ gõ: mọi từ của ô tìm phải nằm trong nhãn hoặc từ khoá (đã bỏ dấu, không phân biệt hoa
 * thường). Ô trống → trả hết; có chữ → tối đa CATALOG_LIMIT mục, nhãn khớp từ đầu xếp trước.
 */
export function filterCatalog(items: readonly CatalogItem[], query: string): CatalogItem[] {
  const folded = foldVi(query);
  if (folded === "") return [...items];
  const tokens = folded.split(" ");
  const scored = items
    .map((item) => {
      const label = foldVi(item.label);
      const haystack = [label, ...item.keywords.map(foldVi)].join(" ");
      return {
        item,
        ok: tokens.every((t) => haystack.includes(t)),
        prefix: label.startsWith(folded),
      };
    })
    .filter((entry) => entry.ok);
  scored.sort((a, b) => Number(b.prefix) - Number(a.prefix));
  return scored.slice(0, CATALOG_LIMIT).map((entry) => entry.item);
}
