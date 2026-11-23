import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";
import { slugParamSchema } from "../browse/browse.schema";

// Params của route nhân viên (design staff-schedule 2.1): dùng lại schema có sẵn. Không route nào
// nhận body; người check-in luôn là req.user.
//   slug: 3–100 ký tự, SLUG_PATTERN (browse.schema)
//   id: số nguyên dương / chuỗi chỉ gồm chữ số, ≤ INT của MySQL (positiveIntId): "abc", "0", "1.5",
//       "1e3", " 1", > 2147483647 → 400
export const staffScheduleParamSchema = slugParamSchema;
export const checkInParamSchema = z.object({ id: positiveIntId });

export type StaffScheduleParam = z.infer<typeof staffScheduleParamSchema>;
export type CheckInParam = z.infer<typeof checkInParamSchema>;
