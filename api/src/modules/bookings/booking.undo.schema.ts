import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";

// Body của 3 API hoàn tác (design ux-power 2.4, 2.7): chỉ nhận `eventId` (dòng lịch sử của thao tác
// cần hoàn tác). z.object bỏ trường lạ: status, userId, fromStatus gửi kèm đều bị bỏ – trạng thái đích
// lấy từ booking_status_events trong DB, không từ body.
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const undoEventBodySchema = z.preprocess(
  (v) => (isPlainObject(v) ? v : {}),
  z.object({ eventId: positiveIntId }),
);

export type UndoEventBody = z.infer<typeof undoEventBodySchema>;
