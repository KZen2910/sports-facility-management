import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";

// Tham số query của /api/admin/dashboard/* (design admin-dashboard 2.1). z.object bỏ tham số lạ.
// overdue-tasks không validate query (không nhận tham số; tham số lạ bị bỏ qua).

export const DASHBOARD_MESSAGES = {
  rangeInvalid: "Khoảng thời gian không hợp lệ",
} as const;

export const DASHBOARD_RANGES = ["7", "30"] as const; // [Q4]

// venueId: positiveIntId – "abc", "1e1", " 2", "0x10", "", > INT, mảng (?venueId=1&venueId=2) → 400
export const venueQuerySchema = z.object({
  venueId: positiveIntId.optional(),
});

// range: chỉ "7" / "30"; thiếu → 7. "15", "07", "7.0", "", mảng → 400
export const occupancyQuerySchema = venueQuerySchema.extend({
  range: z
    .enum(DASHBOARD_RANGES, { error: DASHBOARD_MESSAGES.rangeInvalid })
    .default("7")
    .transform(Number),
});

export type VenueQuery = z.infer<typeof venueQuerySchema>;
export type OccupancyQuery = z.infer<typeof occupancyQuerySchema>;
