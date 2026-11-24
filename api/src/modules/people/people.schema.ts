import { z } from "zod";
import { pageSchema, positiveIntId, searchSchema } from "../../lib/commonSchemas";
import { reasonSchema, REASON_MESSAGE } from "../admin-bookings/adminBookings.schema";
import { emailSchema, nameSchema, phoneSchema } from "../auth/auth.schema";

// Dữ liệu gửi lên của /api/admin/staff và /api/admin/customers (people design 2.2).
// BODY dùng z.strictObject: trường lạ (role, tokenVersion, passwordHash, isActive ở route tạo, …) →
// 400 "Dữ liệu có trường không được phép" (AC-02.5, BR-02) – khác các module trước (strip) vì yêu cầu
// ghi rõ 400. QUERY giữ z.object (tham số lạ bị bỏ, TL-10) như admin-bookings.
// Web dùng CÙNG quy tắc (web/src/lib/validation/people.ts + test parity).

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
  reasonRequired: REASON_MESSAGE,
} as const;

export const PEOPLE_PAGE_SIZE = 20;
export const MAX_VENUE_IDS = 50;

// Lỗi của chính object body: trường lạ → câu "không được phép" (field ""), không phải object → câu JSON
const objectError = (issue: { code?: string }) =>
  issue.code === "unrecognized_keys" ? PEOPLE_MESSAGES.unknownField : PEOPLE_MESSAGES.bodyInvalid;

const strictBody = <T extends z.core.$ZodLooseShape>(shape: T) =>
  z.strictObject(shape, { error: objectError });

// ----- Params / query -----

// :id của nhân viên / khách: "abc", "0", "1.5", > INT → 400
export const idParamSchema = z.object({ id: positiveIntId });

export const ACCOUNT_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type AccountStatusFilter = (typeof ACCOUNT_STATUSES)[number];
const statusFilter = z.enum(ACCOUNT_STATUSES, { error: PEOPLE_MESSAGES.statusInvalid });

// GET /api/admin/staff
export const staffListQuerySchema = z.object({
  q: searchSchema.optional(),
  status: statusFilter.optional(), // thiếu = tất cả
  venueId: positiveIntId.optional(),
  page: pageSchema,
});

export const CUSTOMER_SORTS = ["created_desc", "name_asc", "upcoming_desc"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

// GET /api/admin/customers
export const customerListQuerySchema = z.object({
  q: searchSchema.optional(),
  status: statusFilter.optional(),
  sort: z.enum(CUSTOMER_SORTS, { error: PEOPLE_MESSAGES.sortInvalid }).default("created_desc"),
  page: pageSchema,
});

// ----- Body -----

// Danh sách CUỐI CÙNG mã cụm của nhân viên: 0..50 mã nguyên dương, không trùng
export const venueIdsSchema = z
  .array(positiveIntId, { error: PEOPLE_MESSAGES.venueIdsInvalid })
  .max(MAX_VENUE_IDS, PEOPLE_MESSAGES.venueIdsTooMany)
  .refine((ids) => new Set(ids).size === ids.length, PEOPLE_MESSAGES.venueIdsDuplicate);

// POST /api/admin/staff – chỉ họ tên, email, SĐT, mã cụm. Vai trò do máy chủ đặt STAFF (BR-02).
export const createStaffBodySchema = strictBody({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  venueIds: venueIdsSchema.default([]),
});

// PUT /api/admin/staff/:id/venues – bắt buộc (mảng rỗng = gỡ hết)
export const assignVenuesBodySchema = strictBody({ venueIds: venueIdsSchema });

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

// POST /api/admin/staff/:id/reset-password – KHÔNG body. Không có body / không phải object JSON →
// coi như {} (như cancelBodySchema); có bất kỳ trường nào → 400 (Quản lý không tự đặt mật khẩu).
export const resetPasswordBodySchema = z.preprocess(
  (v) => (isPlainObject(v) ? v : {}),
  strictBody({}),
);

const isActiveSchema = z.boolean({ error: PEOPLE_MESSAGES.isActiveInvalid });

// PATCH /api/admin/staff/:id/status – chỉ isActive (cancelUpcoming / reason là trường lạ ở đây)
export const staffStatusBodySchema = strictBody({ isActive: isActiveSchema });

// PATCH /api/admin/customers/:id/status
//   cancelUpcoming = true → bắt buộc reason (kể cả khi khách đã về 0 đơn sắp tới, Q-QA-02);
//   isActive = true kèm cancelUpcoming = true → 400 ở cancelUpcoming;
//   reason có mà không huỷ → KHÔNG lỗi, service bỏ qua (Q-QA-03) – nhưng vẫn đi qua reasonSchema.
export const customerStatusBodySchema = strictBody({
  isActive: isActiveSchema,
  cancelUpcoming: z.boolean({ error: PEOPLE_MESSAGES.cancelUpcomingInvalid }).default(false),
  reason: reasonSchema.optional(),
}).superRefine((v, ctx) => {
  if (!v.cancelUpcoming) return;
  if (v.isActive) {
    ctx.addIssue({
      code: "custom",
      path: ["cancelUpcoming"],
      message: PEOPLE_MESSAGES.cancelOnlyWhenDeactivating,
    });
  } else if (v.reason === undefined) {
    ctx.addIssue({ code: "custom", path: ["reason"], message: PEOPLE_MESSAGES.reasonRequired });
  }
});

export type IdParam = z.infer<typeof idParamSchema>;
export type StaffListQuery = z.infer<typeof staffListQuerySchema>;
export type CustomerListQuery = z.infer<typeof customerListQuerySchema>;
export type CreateStaffBody = z.infer<typeof createStaffBodySchema>;
export type AssignVenuesBody = z.infer<typeof assignVenuesBodySchema>;
export type StaffStatusBody = z.infer<typeof staffStatusBodySchema>;
export type CustomerStatusBody = z.infer<typeof customerStatusBodySchema>;
