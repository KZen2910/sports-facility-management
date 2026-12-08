import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";
import { IMPORT_MESSAGES } from "./imports.messages";

// `:venueId` của template / preview: chỉ số nguyên dương dạng chữ số ("1e3", "0x10", "1.5" bị từ chối,
// khác z.coerce.number()); vượt INT của MySQL → 400
export const venueParamSchema = z.object({ venueId: positiveIntId });

// Body của /confirm: CHỈ previewId (randomBytes(16) → base64url = 22 ký tự). strict: không nhận lại
// dữ liệu từ trình duyệt (BR-08), trường lạ → 400.
export const PREVIEW_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
export const confirmSchema = z.strictObject({
  previewId: z
    .string({ error: IMPORT_MESSAGES.previewIdInvalid })
    .regex(PREVIEW_ID_PATTERN, { error: IMPORT_MESSAGES.previewIdInvalid }),
});
export type ConfirmInput = z.infer<typeof confirmSchema>;
