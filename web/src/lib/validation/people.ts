import { z } from "zod";
import {
  MAX_INT_ID,
  normalizeReason,
  normalizeSearch,
  reasonSchema,
  searchSchema,
} from "./admin-bookings";
import { emailSchema, nameSchema, phoneSchema } from "./auth";

// Kiểm tra dữ liệu của /admin/staff, /admin/customers (people design 2.2, 4.3). CÙNG quy tắc và
// CÙNG câu với api/src/modules/people/people.schema.ts – test parity (people.parity.test.ts) chạy
// cùng bộ ca qua hai phía.
//   - Họ tên / email / SĐT dùng lại schema đăng ký (auth BR-01, BR-02, BR-04).
//   - Ô tìm, lý do huỷ dùng lại schema của admin-bookings (chuẩn hoá rồi mới đếm).
//   - Web không bao giờ gửi `reason` khi chưa chọn "Huỷ luôn các đơn sắp tới" (Q-QA-03).

export const PEOPLE_MESSAGES = {
  unknownField: "Dữ liệu có trường không được phép",
  bodyInvalid: "Dữ liệu gửi lên phải là JSON",
  statusInvalid: "Trạng thái không hợp lệ",
  sortInvalid: "Sắp xếp không hợp lệ",
  venueIdsInvalid: "Danh sách cụm sân không hợp lệ",
  venueIdsTooMany: "Tối đa 50 cụm sân",
  venueIdsDuplicate: "Danh sách cụm sân bị trùng",
  isActiveInvalid: "Trạng thái không hợp lệ",
  cancelUpcomingInvalid: "Lựa chọn huỷ đơn không hợp lệ",
  cancelOnlyWhenDeactivating: "Chỉ huỷ đơn khi ngừng hoạt động",
  reasonRequired: "Lý do huỷ cần từ 5 đến 300 ký tự",
} as const;

export const PEOPLE_PAGE_SIZE = 20;
export const MAX_VENUE_IDS = 50;
const ID_INVALID = "Mã không hợp lệ";

export const ACCOUNT_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type AccountStatusFilter = (typeof ACCOUNT_STATUSES)[number];

export const CUSTOMER_SORTS = ["created_desc", "name_asc", "upcoming_desc"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

export const isAccountStatus = (v: string): v is AccountStatusFilter =>
  (ACCOUNT_STATUSES as readonly string[]).includes(v);
export const isCustomerSort = (v: string): v is CustomerSort =>
  (CUSTOMER_SORTS as readonly string[]).includes(v);

export { normalizeReason, normalizeSearch };

// --- Ô tìm (BR-09, AC-01.3) ----------------------------------------------------------------------

/** Ô tìm của hai trang: "" = không lọc; có chữ (kể cả chỉ khoảng trắng) → chuẩn hoá rồi kiểm 2..100. */
export const peopleSearchFormSchema = z.object({
  q: z.string().superRefine((raw, ctx) => {
    if (raw === "") return;
    const parsed = searchSchema.safeParse(normalizeSearch(raw));
    if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0].message });
  }),
});

// --- Cụm sân được gán (BR-05) --------------------------------------------------------------------

/** Danh sách CUỐI CÙNG mã cụm: 0..50 mã nguyên dương, không trùng (như venueIdsSchema của API). */
export const venueIdsSchema = z
  .array(z.number(ID_INVALID).int(ID_INVALID).positive(ID_INVALID).max(MAX_INT_ID, ID_INVALID), {
    error: PEOPLE_MESSAGES.venueIdsInvalid,
  })
  .max(MAX_VENUE_IDS, PEOPLE_MESSAGES.venueIdsTooMany)
  .refine((ids) => new Set(ids).size === ids.length, PEOPLE_MESSAGES.venueIdsDuplicate);

// --- Thêm nhân viên (US-02) ----------------------------------------------------------------------

export const createStaffFormSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  venueIds: venueIdsSchema,
});

export type CreateStaffFormValues = z.input<typeof createStaffFormSchema>;
/** Body của POST /api/admin/staff (đã chuẩn hoá: email chữ thường, SĐT "0…", họ tên NFC). */
export type CreateStaffInput = z.output<typeof createStaffFormSchema>;

// --- Ngừng hoạt động khách (US-07, BR-14) --------------------------------------------------------

export type DeactivateCustomerBody =
  { isActive: false } | { isActive: false; cancelUpcoming: true; reason: string };

/**
 * Hộp "Ngừng hoạt động" của khách: ô chọn "Huỷ luôn các đơn sắp tới" + lý do. Chọn huỷ → lý do bắt
 * buộc theo reasonSchema (cùng câu với API). Không chọn → bỏ qua ô lý do, body KHÔNG có `reason`.
 * Kết quả parse là body gửi đi.
 */
export const deactivateCustomerFormSchema = z
  .object({ cancelUpcoming: z.boolean(), reason: z.string() })
  .superRefine((v, ctx) => {
    if (!v.cancelUpcoming) return;
    const parsed = reasonSchema.safeParse(v.reason);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: parsed.error.issues[0].message });
    }
  })
  .transform((v): DeactivateCustomerBody =>
    v.cancelUpcoming
      ? { isActive: false, cancelUpcoming: true, reason: normalizeReason(v.reason) }
      : { isActive: false },
  );

export type DeactivateCustomerFormValues = z.input<typeof deactivateCustomerFormSchema>;
