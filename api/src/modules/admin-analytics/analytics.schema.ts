import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";
import { ADMIN_BOOKINGS_MESSAGES, dateString } from "../admin-bookings/adminBookings.schema";
import {
  ANALYTICS_GROUPS,
  MAX_ANALYTICS_DAYS,
  MAX_DAY_GROUP_DAYS,
  daysBetween,
} from "./analytics.periods";

// Tham số query của /api/admin/analytics/* (design admin-analytics 2.2). Web nạp thẳng file này để dùng
// CÙNG câu báo lỗi (test parity). z.object bỏ tham số lạ; riêng A6 dùng strictObject.

export const ANALYTICS_MESSAGES = {
  dateInvalid: ADMIN_BOOKINGS_MESSAGES.dateInvalid, // "Ngày không hợp lệ"
  toBeforeFrom: "Ngày kết thúc phải từ ngày bắt đầu trở đi",
  rangeTooLong: `Chỉ xem tối đa ${MAX_ANALYTICS_DAYS} ngày một lần`,
  dayTooLong: `Khoảng dài hơn ${MAX_DAY_GROUP_DAYS} ngày, hãy xem theo tuần hoặc tháng`,
  groupInvalid: "Cách xem không hợp lệ",
  unsupported: "Tham số không hỗ trợ khi xuất Excel",
} as const;

export { ANALYTICS_GROUPS, MAX_ANALYTICS_DAYS, MAX_DAY_GROUP_DAYS };

type RangeValue = {
  from: string;
  to: string;
  group?: (typeof ANALYTICS_GROUPS)[number] | undefined;
};

// to ≥ from và tối đa 366 ngày (tính cả hai đầu)
const refineRange = (v: RangeValue, ctx: z.RefinementCtx) => {
  if (v.to < v.from) {
    ctx.addIssue({ code: "custom", path: ["to"], message: ANALYTICS_MESSAGES.toBeforeFrom });
  } else if (daysBetween(v.from, v.to) > MAX_ANALYTICS_DAYS) {
    ctx.addIssue({ code: "custom", path: ["to"], message: ANALYTICS_MESSAGES.rangeTooLong });
  }
};

// group = "day" chỉ cho khoảng ≤ 92 ngày (khoảng sai thứ tự / quá dài đã báo ở refineRange)
const refineGroup = (v: RangeValue, ctx: z.RefinementCtx) => {
  if (v.to < v.from || daysBetween(v.from, v.to) > MAX_ANALYTICS_DAYS) return;
  if (v.group === "day" && daysBetween(v.from, v.to) > MAX_DAY_GROUP_DAYS) {
    ctx.addIssue({ code: "custom", path: ["group"], message: ANALYTICS_MESSAGES.dayTooLong });
  }
};

const base = {
  from: dateString,
  to: dateString,
  venueId: positiveIntId.optional(),
  sportId: positiveIntId.optional(),
};

// Zod 4 không .extend được schema đã superRefine → khai báo shape trước, refine sau
const groupShape = {
  ...base,
  group: z.enum(ANALYTICS_GROUPS, { error: ANALYTICS_MESSAGES.groupInvalid }).optional(), // thiếu → autoGroup
};
const compare = z.enum(["0", "1"]).default("1");

// A1, A3, A4
export const rangeQuerySchema = z.object(base).superRefine(refineRange);
// A5
export const groupedQuerySchema = z
  .object(groupShape)
  .superRefine(refineRange)
  .superRefine(refineGroup);
// A2
export const timeseriesQuerySchema = z
  .object({ ...groupShape, compare })
  .superRefine(refineRange)
  .superRefine(refineGroup);
// A6: tham số lạ → 400 như excel-export
export const exportQuerySchema = z
  .strictObject({ ...groupShape, compare }, { error: ANALYTICS_MESSAGES.unsupported })
  .superRefine(refineRange)
  .superRefine(refineGroup);

export type RangeQuery = z.infer<typeof rangeQuerySchema>;
export type GroupedQuery = z.infer<typeof groupedQuerySchema>;
export type TimeseriesQuery = z.infer<typeof timeseriesQuerySchema>;
export type ExportQuery = z.infer<typeof exportQuerySchema>;
